import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';
import { decide, execute } from '@/lib/agents/actions';
import {
  automationById,
  createAutomation,
  editAutomation,
  restoreVersion,
  switchAutomation,
  testRun,
  type AutomationInput,
} from '@/lib/automation';
import { createContact } from '@/lib/crm/contacts';
import { createDeal, createPipeline, moveDeal } from '@/lib/crm/sales';
import { openDatabase, type Database, type TenantScope } from '@/lib/db';
import { connect, urls } from '../support/database';
import { inBusiness } from '../support/members';
import { pump } from '../support/pump';
import { newShop, type Shop } from '../support/shop';

let db: Database;
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
  db = openDatabase(urls.app);
});
afterAll(async () => {
  await db.close();
  await owner.end();
});

async function sales(shop: Shop) {
  await shop.as(shop.boss, (s) =>
    createPipeline(s, { name: 'Sales', open: ['New', 'Offer'], won: 'Won', lost: 'Lost' }),
  );
  return shop.as(shop.boss, (s) =>
    s.tx.pipelineStage.findMany({
      orderBy: { position: 'asc' },
      select: { id: true, pipelineId: true },
    }),
  );
}
const deal = (shop: Shop, contactId: string, pipelineId: string, amount = '1000000') =>
  shop.as(shop.boss, (s) =>
    createDeal(s, { title: 'Deal', contactId, pipelineId, amount, currency: 'IRR' }),
  );
/** Written and switched on by the owner of the shop, or somebody else. */
async function on(shop: Shop, input: AutomationInput, by = shop.boss) {
  const { id, version } = await shop.as(by, (s) => createAutomation(s, input));
  await shop.as(by, (s) => switchAutomation(s, { id, version, on: true }));
  return id;
}
const work = (shop: Shop, early = false) => pump(db, owner, shop.businessId, early);
const read = (shop: Shop, id: string) => shop.as(shop.boss, (s) => automationById(s, id));
const tasks = (shop: Shop) =>
  shop.as(shop.boss, (s) => s.tx.task.findMany({ select: { title: true, ownerId: true } }));

describe('an automation', () => {
  it('asks, acts once for each event, and fills in the name', async () => {
    const shop = await newShop(db, owner);
    const stages = await sales(shop);
    const id = await on(shop, {
      name: 'Big deals',
      trigger: 'deal.created',
      steps: [
        { do: 'if', field: 'amount_from', value: '50000000' },
        { do: 'task', title: 'زنگ به {customer}', days: 1 },
        { do: 'note', text: 'معامله‌ی بزرگ' },
        { do: 'add_tag', tag: 'مهم' },
        { do: 'tell', text: 'یک معامله‌ی بزرگ آمد', to: 'owner' },
      ],
    });
    const contact = await shop.customer();
    const { pipelineId } = stages[0]!;
    await deal(shop, contact.id, pipelineId, '1000');
    await deal(shop, contact.id, pipelineId, '9000000');
    await work(shop);
    // The same event arrives a second time, because a worker died.
    await inBusiness(owner, shop.businessId, () =>
      owner.query(`update "OutboxEvent" set status = 'pending'`),
    );
    await work(shop);
    const { runs } = await read(shop, id);
    expect(runs.map(({ state, reason }) => [state, reason])).toEqual([
      ['done', null],
      ['skipped', 'condition'],
    ]);
    expect(await tasks(shop)).toEqual([{ title: 'زنگ به مشتری نمونه', ownerId: shop.boss }]);
    const row = await shop.as(shop.boss, (s) => s.tx.contact.findFirstOrThrow());
    expect(row.tags).toEqual(['مهم']);
    expect(await shop.alerts()).toContain('automation_note');
  });

  it('that starts itself is stopped, switched off and reported', async () => {
    const shop = await newShop(db, owner);
    const [first, second] = await sales(shop);
    const id = await on(shop, {
      name: 'Back and forth',
      trigger: 'deal.moved',
      steps: [{ do: 'move', stageId: first!.id }],
    });
    const contact = await shop.customer();
    const one = await deal(shop, contact.id, first!.pipelineId);
    await shop.as(shop.boss, (s) =>
      moveDeal(s, { id: one.id, version: one.version, stageId: second!.id }),
    );
    expect(await work(shop)).toBeLessThan(10);
    const found = await read(shop, id);
    expect([found.status, found.stopReason]).toEqual(['stopped', 'loop']);
    expect(found.runs.map(({ state, reason }) => [state, reason])).toEqual([
      ['stopped', 'loop'],
      ['done', null],
    ]);
    expect(await shop.alerts()).toContain('automation_stopped');
    const { version } = await shop.as(shop.boss, (s) => s.tx.deal.findFirstOrThrow());
    expect(version).toBe(3);
  });

  it('that starts another one, which starts the first, is stopped too', async () => {
    const shop = await newShop(db, owner);
    const [first, second] = await sales(shop);
    const swap = (name: string, from: string, to: string) =>
      on(shop, {
        name,
        trigger: 'deal.moved',
        steps: [
          { do: 'if', field: 'stage', value: from },
          { do: 'move', stageId: to },
        ],
      });
    const a = await swap('A', second!.id, first!.id);
    const b = await swap('B', first!.id, second!.id);
    const contact = await shop.customer();
    const one = await deal(shop, contact.id, first!.pipelineId);
    await shop.as(shop.boss, (s) =>
      moveDeal(s, { id: one.id, version: one.version, stageId: second!.id }),
    );
    expect(await work(shop)).toBeLessThan(30);
    const states = [(await read(shop, a)).status, (await read(shop, b)).status];
    expect(states).toContain('stopped');
  });

  it('waits, asks again after the wait, and does nothing after it was switched off', async () => {
    const shop = await newShop(db, owner);
    const [first, , won] = await sales(shop);
    const id = await on(shop, {
      name: 'Follow a deal',
      trigger: 'deal.created',
      steps: [
        { do: 'wait', minutes: 60 },
        { do: 'if', field: 'still_open', value: 'yes' },
        { do: 'task', title: 'پیگیری', days: 0 },
      ],
    });
    const contact = await shop.customer();
    const one = await deal(shop, contact.id, first!.pipelineId);
    await deal(shop, contact.id, first!.pipelineId);
    await work(shop);
    expect((await read(shop, id)).runs.map(({ state }) => state)).toEqual(['waiting', 'waiting']);
    await shop.as(shop.boss, (s) =>
      moveDeal(s, { id: one.id, version: one.version, stageId: won!.id }),
    );
    // An hour later.
    await inBusiness(owner, shop.businessId, () =>
      owner.query(`update "AutomationRun" set "resumeAt" = now()`),
    );
    await work(shop, true);
    expect((await read(shop, id)).runs.map(({ state }) => state)).toEqual(['done', 'skipped']);
    expect(await tasks(shop)).toHaveLength(1);

    await deal(shop, contact.id, first!.pipelineId);
    await work(shop);
    const { version } = await read(shop, id);
    await shop.as(shop.boss, (s) => switchAutomation(s, { id, version, on: false }));
    await inBusiness(owner, shop.businessId, () =>
      owner.query(`update "AutomationRun" set "resumeAt" = now()`),
    );
    await work(shop, true);
    expect((await read(shop, id)).runs[0]).toMatchObject({ state: 'stopped', reason: 'off' });
    expect(await tasks(shop)).toHaveLength(1);
  });

  it('writes to a customer only after somebody has said yes', async () => {
    const shop = await newShop(db, owner);
    const contact = await shop.customer();
    await shop.chat(contact.id);
    const id = await on(shop, {
      name: 'Hello',
      trigger: 'task.done',
      steps: [{ do: 'message', text: 'سلام {customer}' }],
    });
    const { createTask, completeTask } = await import('@/lib/crm/tasks');
    const task = await shop.as(shop.boss, (s) =>
      createTask(s, { title: 'x', contactId: contact.id, dueAt: new Date() }),
    );
    await shop.as(shop.boss, (s) => completeTask(s, task.id, task.version));
    await work(shop);
    expect((await read(shop, id)).runs[0]!.state).toBe('done');
    const out = (s: TenantScope) => s.tx.inboxMessage.count({ where: { direction: 'out' } });
    expect(await shop.as(shop.boss, out)).toBe(0);
    const slip = await shop.as(shop.boss, (s) => s.tx.agentRequest.findFirstOrThrow());
    expect(slip).toMatchObject({
      state: 'pending',
      agent: 'followup',
      payload: { body: 'سلام مشتری نمونه' },
    });
    await shop.as(shop.boss, (s) => decide(s, slip.id, slip.digest, true));
    await shop.as(shop.boss, (s) => execute(s, slip.id, slip.digest));
    expect(await shop.as(shop.boss, out)).toBe(1);
  });

  it('has the rights of whoever switched it on, and stops when they are gone', async () => {
    const shop = await newShop(db, owner);
    const [first] = await sales(shop);
    const manager = await shop.member({ role: 'manager' });
    const seller = await shop.member({ role: 'seller' });
    const input: AutomationInput = {
      name: 'Task',
      trigger: 'deal.created',
      steps: [{ do: 'task', title: 'x', days: 0 }],
    };
    await expect(shop.as(seller, (s) => createAutomation(s, input))).rejects.toThrow(
      'access.denied',
    );
    const id = await on(shop, input, manager);
    await inBusiness(owner, shop.businessId, () =>
      owner.query(`update "Membership" set status = 'inactive' where "userId" = $1`, [manager]),
    );
    const contact = await shop.customer();
    await deal(shop, contact.id, first!.pipelineId);
    await work(shop);
    const found = await read(shop, id);
    expect(found.runs[0]).toMatchObject({ state: 'failed', reason: 'access.denied' });
    expect(found.stopReason).toBe('runner');
    expect(await tasks(shop)).toEqual([]);
  });

  it('keeps its versions, and a run goes on with the one it began with', async () => {
    const shop = await newShop(db, owner);
    const [first] = await sales(shop);
    const input: AutomationInput = {
      name: 'Versions',
      trigger: 'deal.created',
      steps: [
        { do: 'wait', minutes: 1 },
        { do: 'task', title: 'old', days: 0 },
      ],
    };
    const id = await on(shop, input);
    const contact = await shop.customer();
    await deal(shop, contact.id, first!.pipelineId);
    await work(shop);
    let { version } = await read(shop, id);
    await shop.as(shop.boss, (s) =>
      editAutomation(s, { ...input, id, version, steps: [{ do: 'task', title: 'new', days: 0 }] }),
    );
    await inBusiness(owner, shop.businessId, () =>
      owner.query(`update "AutomationRun" set "resumeAt" = now()`),
    );
    await work(shop, true);
    await deal(shop, contact.id, first!.pipelineId);
    await work(shop);
    expect((await tasks(shop)).map(({ title }) => title).toSorted()).toEqual(['new', 'old']);
    version = (await read(shop, id)).version;
    await shop.as(shop.boss, (s) => restoreVersion(s, { id, version, round: 1 }));
    const back = await read(shop, id);
    expect([back.round, back.steps.length, back.versions.length]).toEqual([3, 2, 3]);
  });

  it('shows in a test what it would do, and writes nothing', async () => {
    const shop = await newShop(db, owner);
    const stages = await sales(shop);
    const { id } = await shop.as(shop.boss, (s) =>
      createAutomation(s, {
        name: 'Test',
        trigger: 'deal.created',
        steps: [
          { do: 'wait', minutes: 60 },
          { do: 'task', title: 'x', days: 0 },
          { do: 'message', text: 'x' },
        ],
      }),
    );
    await expect(shop.as(shop.boss, (s) => testRun(s, id))).rejects.toThrow(
      'automation.nothing_to_test',
    );
    const contact = await shop.customer();
    await deal(shop, contact.id, stages[0]!.pipelineId);
    const run = await shop.as(shop.boss, (s) => testRun(s, id));
    expect((run.log as { what: string }[]).map(({ what }) => what)).toEqual([
      'waits',
      'would',
      'refused',
    ]);
    expect(await tasks(shop)).toEqual([]);
  });

  it('keeps to the plan, to what fits, and to a number of runs', async () => {
    const shop = await newShop(db, owner);
    const [first] = await sales(shop);
    const input: AutomationInput = {
      name: 'One',
      trigger: 'customer.created',
      steps: [{ do: 'note', text: 'x' }],
    };
    for (const [steps, code] of [
      [[{ do: 'move', stageId: first!.id }], 'automation.fit'],
      [
        [
          { do: 'note', text: 'x' },
          { do: 'wait', minutes: 1 },
        ],
        'automation.end',
      ],
      [[{ do: 'note', text: '' }], 'automation.content'],
    ] as const)
      await expect(
        shop.as(shop.boss, (s) => createAutomation(s, { ...input, steps: steps as never })),
      ).rejects.toThrow(code);
    await inBusiness(owner, shop.businessId, () =>
      owner.query(
        `insert into "SubscriptionLimit" ("businessId", name, value) values ($1, 'automations', 1)`,
        [shop.businessId],
      ),
    );
    const id = await on(shop, input);
    await expect(on(shop, input)).rejects.toThrow('plan.automations_full');
    await inBusiness(owner, shop.businessId, () =>
      owner.query(
        `insert into "AutomationRun" ("businessId", "automationId", round, "eventKey", subject,
           "subjectKey", state) select $1, $2, 1, 'n' || n, '{}', 'x', 'done' from generate_series(1, 300) n`,
        [shop.businessId, id],
      ),
    );
    await shop.as(shop.boss, (s) => createContact(s, { name: 'x', branchId: shop.branchId }));
    await work(shop);
    expect((await read(shop, id)).stopReason).toBe('rate');
  });
});
