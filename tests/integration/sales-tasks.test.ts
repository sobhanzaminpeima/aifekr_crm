import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createContact } from '@/lib/crm/contacts';
import { createPipeline, pipelines, board, createDeal, moveDeal } from '@/lib/crm/sales';
import { createTask, completeTask, tasks } from '@/lib/crm/tasks';
import { giveRecords } from '@/lib/staff/transfer';
import type { TenantScope } from '@/lib/db';
import { connect, newBusinesses, testDatabase } from '../support/database';
import { newBranch, newMember } from '../support/members';

const db = testDatabase(4);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
});
afterAll(async () => {
  await db.close();
  await owner.end();
});
const stages = { name: 'فروش', open: ['سرنخ', 'مذاکره'], won: 'فروخته شد', lost: 'ناموفق' };
async function setup() {
  const [businessId] = (await newBusinesses(owner, 1)) as [string];
  const branchId = await newBranch(owner, businessId);
  const boss = await newMember(owner, businessId, { role: 'owner' });
  const seller = await newMember(owner, businessId, { role: 'seller', branches: [branchId] });
  const second = await newMember(owner, businessId, { role: 'seller', branches: [branchId] });
  const as = <T>(id: string, fn: (s: TenantScope) => Promise<T>) =>
    db.withTenant({ businessId, actor: { type: 'user', id } }, fn);
  const { id: contactId } = await as(seller, (s) => createContact(s, { branchId, name: 'مریم' }));
  const pipelineId = await as(boss, (s) => createPipeline(s, stages));
  const flow = (await as(seller, pipelines))[0]!.stages;
  const input = {
    pipelineId,
    contactId,
    title: 'سفارش',
    currency: 'IRR',
    amount: '۱۲۰٬۰۰۰',
    expectedOn: '2027-01-05',
  };
  const { id } = await as(seller, (s) => createDeal(s, input));
  return { as, boss, seller, second, contactId, pipelineId, flow, input, id };
}

it('keeps integer rials, scopes the board and requires a loss reason', async () => {
  const { as, seller, second, pipelineId, flow, id } = await setup();
  expect(await as(seller, (s) => board(s, pipelineId))).toMatchObject([
    { id, value: 1200000n, currency: 'IRR', stageId: flow[0]!.id },
  ]);
  expect(await as(second, (s) => board(s, pipelineId))).toEqual([]);
  const lost = { id, stageId: flow[3]!.id, version: 1 };
  await expect(as(seller, (s) => moveDeal(s, lost))).rejects.toThrow('crm.loss_reason');
  await expect(as(second, (s) => moveDeal(s, { ...lost, reason: 'test' }))).rejects.toThrow(
    'not_found',
  );
  await as(seller, (s) => moveDeal(s, { ...lost, reason: 'قیمت' }));
  const [row] = await as(seller, (s) => board(s, pipelineId));
  expect(row?.history).toMatchObject([{ version: 2, reason: 'قیمت' }, { version: 1 }]);
  await expect(as(seller, (s) => createPipeline(s, stages))).rejects.toThrow('access.denied');
});

it('rejects moves across pipelines and serializes two editors', async () => {
  const { as, boss, seller, pipelineId, flow, id } = await setup();
  await as(boss, (s) => createPipeline(s, { ...stages, name: 'جدید' }));
  const another = (await as(boss, pipelines))[1]!;
  await expect(
    as(boss, (s) => moveDeal(s, { id, stageId: another.stages[0]!.id, version: 1 })),
  ).rejects.toThrow('not_found');
  const moves = await Promise.allSettled(
    [flow[1]!, flow[2]!].map((stage) =>
      as(seller, (s) => moveDeal(s, { id, stageId: stage.id, version: 1 })),
    ),
  );
  expect(moves.filter((m) => m.status === 'fulfilled')).toHaveLength(1);
  expect(moves.find((m) => m.status === 'rejected')?.reason).toMatchObject({
    code: 'crm.conflict',
  });
  expect((await as(boss, (s) => board(s, pipelineId)))[0]?.history).toHaveLength(2);
});

it('links only visible work and carries the reminder into a single recurrence', async () => {
  const { as, seller, second, contactId, id } = await setup();
  const input = {
    contactId,
    dealId: id,
    title: 'تماس',
    dueAt: new Date('2026-03-20T12:00Z'),
    remindAt: new Date('2026-03-20T11:30Z'),
    repeatDays: 1,
  };
  await expect(as(second, (s) => createTask(s, input))).rejects.toThrow('not_found');
  const task = await as(seller, (s) => createTask(s, input));
  expect(await as(second, (s) => tasks(s))).toEqual([]);
  const outcomes = await Promise.allSettled(
    [1, 2].map(() => as(seller, (s) => completeTask(s, task.id, task.version))),
  );
  expect(outcomes.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  expect(await as(seller, (s) => tasks(s))).toMatchObject([
    { dueAt: new Date('2026-03-21T12:00Z'), remindAt: new Date('2026-03-21T11:30Z') },
  ]);
});
it('hands customer, deal and task to an eligible colleague in one transaction', async () => {
  const { as, boss, seller, second, contactId, pipelineId } = await setup();
  await as(seller, (s) => createTask(s, { contactId, title: 'کار', dueAt: new Date() }));
  expect(await as(boss, (s) => giveRecords(s, { from: seller, to: second }))).toMatchObject({
    contacts: 1,
    deals: 1,
    tasks: 1,
  });
  expect(await as(seller, (s) => tasks(s))).toHaveLength(0);
  expect(await as(second, (s) => tasks(s))).toHaveLength(1);
  expect(await as(second, (s) => board(s, pipelineId))).toHaveLength(1);
});

it('refuses pipeline changes by a seller and preserves work across merge and undo', async () => {
  const { as, boss, seller, second, contactId, id } = await setup();
  await expect(as(seller, (s) => createPipeline(s, stages))).rejects.toThrow('access.denied');
  const { linkedWork } = await import('@/lib/crm/sales');
  const { mergePair } = await import('@/lib/crm/merge');
  const first = await as(boss, (s) => s.tx.contact.findFirstOrThrow({ where: { id: contactId } }));
  const create = () =>
    as(seller, (s) =>
      createContact(s, { branchId: first.branchId, name: 'مریم', emails: ['mary@example.test'] }),
    );
  const main = await create(),
    other = await create();
  const item = await as(seller, (s) =>
    createTask(s, { title: 'پیگیری', contactId: other.id, dueAt: new Date() }),
  );
  const pair = {
    id: main.id,
    version: 1,
    other: other.id,
    otherVersion: 1,
    confirmed: true as const,
  };
  await as(boss, (s) => mergePair(s, { ...pair, undo: false }));
  expect((await as(seller, (s) => linkedWork(s, main.id))).tasks).toMatchObject([{ id: item.id }]);
  await expect(as(second, (s) => linkedWork(s, main.id))).rejects.toThrow('not_found');
  await as(boss, (s) => mergePair(s, { ...pair, version: 2, otherVersion: 2, undo: true }));
  expect((await as(seller, (s) => linkedWork(s, main.id))).tasks).toEqual([]);
  expect((await as(seller, (s) => linkedWork(s, other.id))).tasks).toMatchObject([{ id: item.id }]);
  expect((await as(seller, (s) => linkedWork(s, contactId))).deals).toMatchObject([{ id }]);
});

it('scopes the daily report and shows a single in-product reminder until completion', async () => {
  const { overview } = await import('@/lib/crm/today');
  const { as, seller, second, contactId } = await setup();
  const dayReport = (actor: string) => as(actor, (s) => overview(s, 'Asia/Tehran'));
  const task = await as(seller, (s) =>
    createTask(s, {
      title: 'جلسه',
      contactId,
      dueAt: new Date(),
      remindAt: new Date(Date.now() - 900000),
    }),
  );
  expect(await dayReport(seller)).toMatchObject({
    open: 1,
    fresh: 1,
    due: 1,
    reminders: [{ id: task.id }],
  });
  expect(await dayReport(second)).toMatchObject({ open: 0, fresh: 0, due: 0, reminders: [] });
  await as(seller, (s) => completeTask(s, task.id, 1));
  expect(await dayReport(seller)).toMatchObject({ due: 0, reminders: [] });
});
