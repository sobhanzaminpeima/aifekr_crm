import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { completeTask, createTask } from '@/lib/crm/tasks';
import { createDeal, createPipeline, moveDeal } from '@/lib/crm/sales';
import { creditInvoice, issueInvoice, createInvoice } from '@/lib/invoices/invoices';
import { recordInvoicePayment } from '@/lib/invoices/money';
import {
  datasetsFor,
  dropReport,
  READY,
  reportForFile,
  runReport,
  savedReports,
  saveReport,
  type ReadyName,
} from '@/lib/reports';
import { removeTarget, setTarget, targetDay, targetsOf } from '@/lib/reports/targets';
import { cancelOrder, confirmOrder, createOrder, orderById } from '@/lib/shop/orders';
import { recordPayment } from '@/lib/shop/payments';
import { returnGoods } from '@/lib/shop/returns';
import { dayIn, namedRange, partsOf, type Day } from '@/lib/time';
import { connect, testDatabase } from '../support/database';
import { newOffice, proofOf, type Office } from '../support/invoice';
import { inBusiness } from '../support/members';

const db = testDatabase(4);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
});
afterAll(async () => {
  await db.close();
  await owner.end();
});
const zone = 'Asia/Tehran';
const nonce = () => crypto.randomUUID();

type Row = Record<string, unknown>;
/** Every row of a table as it is stored, without a condition. The sums below are made in here. */
const table = async (office: Office, name: string): Promise<Row[]> =>
  (
    await inBusiness(owner, office.businessId, () =>
      owner.query<{ row: Row }>(
        `select to_jsonb(t) as row from "${name}" t where t."businessId" = $1`,
        [office.businessId],
      ),
    )
  ).rows.map(({ row }) => row);

async function filled() {
  const office = await newOffice(db, owner);
  const { run, contactId, member, branchId, issued, line, as } = office;
  const seller = await member({ role: 'seller' });
  await run((s) =>
    createPipeline(s, { name: 'P', open: ['New', 'Offer'], won: 'Won', lost: 'Lost' }),
  );
  const stages = await run((s) => s.tx.pipelineStage.findMany({ orderBy: { position: 'asc' } }));
  const coat = await office.goods(100);
  const scarf = await office.goods(100, { name: 'روسری', price: 2_000_000n });
  const theirs = (await office.customer(seller)).id;
  const orders: string[] = [];
  for (const [index, variantId] of [coat, scarf, coat, scarf, coat, scarf].entries()) {
    const by = index % 2 ? seller : office.boss;
    const { id } = await as(by, (s) =>
      createOrder(s, {
        contactId: by === seller ? theirs : contactId,
        lines: [{ variantId: variantId.variantId, quantity: index + 1 }],
        shipping: BigInt(index) * 100_000n,
        place: true,
      }),
    );
    orders.push(id);
    const { version } = await run((s) => orderById(s, id));
    if (index < 5) await run((s) => confirmOrder(s, { id, version }));
  }
  const version = async (id: string) => (await run((s) => orderById(s, id))).version;
  const cancelled = await version(orders[2]!);
  await run((s) => cancelOrder(s, { id: orders[2]!, version: cancelled, reason: 'x' }));
  // Confirmed long ago, so in no report of this month.
  await inBusiness(owner, office.businessId, () =>
    owner.query(`update "Order" set "confirmedAt" = now() - interval '3 years' where id = $1`, [
      orders[3],
    ]),
  );
  const paidVersion = await version(orders[0]!);
  await run((s) =>
    recordPayment(s, {
      id: orders[0]!,
      version: paidVersion,
      nonce: nonce(),
      amount: 5_000_000n,
      method: 'cash',
    }),
  );
  const one = await issued({ lines: [line(3_000_000n, 2)] });
  const two = await issued({ lines: [line(7_000_000n)] });
  await run((s) => createInvoice(s, office.draft()));
  const oneAt = await office.at(one.id);
  await run((s) =>
    recordInvoicePayment(s, {
      ...oneAt,
      nonce: nonce(),
      amount: 2_000_000n,
      method: 'transfer',
    }),
  );
  const { lines } = await office.read(two.id);
  const at = await office.at(two.id);
  await run((s) =>
    creditInvoice(s, {
      ...at,
      nonce: nonce(),
      reason: 'x',
      lines: [{ lineId: lines[0]!.id, quantity: 1 }],
    }),
  );
  const { pipelineId } = stages[0]!;
  for (const [index, by] of [office.boss, seller, seller].entries()) {
    const deal = await as(by, (s) =>
      createDeal(s, {
        title: 'D',
        contactId: by === seller ? theirs : contactId,
        pipelineId,
        amount: String(1_000_000 * (index + 1)),
        currency: 'IRR',
      }),
    );
    if (index)
      await as(by, (s) =>
        moveDeal(s, {
          id: deal.id,
          version: deal.version,
          stageId: stages.find(({ state }) => state === (index === 1 ? 'won' : 'lost'))!.id,
          reason: 'x',
        }),
      );
  }
  const task = await run((s) => createTask(s, { title: 't', contactId, dueAt: new Date() }));
  await run((s) => completeTask(s, task.id, task.version));
  await run((s) =>
    createTask(s, { title: 't', contactId, dueAt: new Date(Date.now() - 3_600_000) }),
  );
  const chat = await office.chat(contactId);
  await inBusiness(owner, office.businessId, () =>
    owner.query(
      `insert into "InboxMessage" ("businessId", "conversationId", position, direction, dedupe, content, status)
       select $1, $2, n, case when n < 4 then 'in' else 'out' end, n::text, '{}', 'done'
       from generate_series(1, 5) n`,
      [office.businessId, chat],
    ),
  );
  return { ...office, seller, orders, branchId };
}

it('every ready report has the total of an independent count of the stored rows', async () => {
  const office = await filled();
  const today = dayIn(new Date(), zone);
  const all = {
    orders: await table(office, 'Order'),
    lines: await table(office, 'OrderLine'),
    deals: await table(office, 'Deal'),
    stages: await table(office, 'PipelineStage'),
    invoices: await table(office, 'Invoice'),
    payments: await table(office, 'Payment'),
    contacts: await table(office, 'Contact'),
    tasks: await table(office, 'Task'),
    messages: await table(office, 'InboxMessage'),
  };
  const sum = (rows: Row[], of: (row: Row) => number) =>
    BigInt(rows.reduce((total, row) => total + of(row), 0));
  const within = (name: ReadyName) => {
    const { from, to } = namedRange(READY[name].range, today, 'jalali', 0);
    return (at: unknown) => {
      if (!at) return false;
      const text = String(at);
      const day = text.length === 10 ? text : dayIn(new Date(text), zone);
      return day >= from && day <= to;
    };
  };
  const sold = (name: ReadyName) =>
    all.orders.filter((o) => o.status !== 'cancelled' && within(name)(o.confirmedAt));
  const amount = (o: Row) => Number(o.total) - Number(o.shipping);
  const stage = (deal: Row) => all.stages.find(({ id }) => id === deal.stageId)!;
  const expected: Record<ReadyName, bigint> = {
    sales_by_month: sum(sold('sales_by_month'), amount),
    sales_by_day: sum(sold('sales_by_day'), amount),
    sales_by_owner: sum(sold('sales_by_owner'), amount),
    sales_by_channel: sum(sold('sales_by_channel'), amount),
    best_goods: sum(
      all.lines.filter((l) => sold('best_goods').some(({ id }) => id === l.orderId)),
      (l) => Number(l.total),
    ),
    deals_by_stage: sum(
      all.deals.filter((d) => within('deals_by_stage')(d.createdAt)),
      (d) => Number(d.value),
    ),
    won_by_owner: sum(
      all.deals.filter((d) => stage(d).state === 'won'),
      (d) => Number(d.value),
    ),
    invoices_open: sum(
      all.invoices.filter((i) => i.kind === 'invoice' && i.status === 'issued'),
      (i) =>
        Math.max(0, Number(i.total) - Number(i.credited) - (Number(i.paid) - Number(i.refunded))),
    ),
    money_in: sum(
      all.payments.filter((p) => p.status === 'verified' && within('money_in')(p.verifiedAt)),
      (p) => Number(p.amount),
    ),
    new_customers: BigInt(all.contacts.length),
    tasks_by_owner: BigInt(all.tasks.filter((t) => within('tasks_by_owner')(t.dueAt)).length),
    messages_by_day: BigInt(all.messages.length),
  };
  for (const name of Object.keys(READY) as ReadyName[]) {
    const found = await office.run((s) => runReport(s, READY[name]));
    expect([name, found.total]).toEqual([name, expected[name]]);
    // A total that says nothing would prove nothing.
    expect(found.total, name).toBeGreaterThan(0n);
    // The rows of a sum are its parts.
    expect(
      found.rows.reduce((total, { value }) => total + value, 0n),
      name,
    ).toBe(found.total);
  }
});

it('gives the months of the Jalali calendar, names, and the average', async () => {
  const office = await filled();
  const { run } = office;
  const months = await run((s) => runReport(s, READY.sales_by_month));
  const { year, month } = partsOf(dayIn(new Date(), zone), 'jalali');
  expect(months.rows.map(({ key }) => key)).toEqual([`${year}-${String(month).padStart(2, '0')}`]);
  await owner.query(`update "User" set name = 'نگار' where id = any($1)`, [
    [office.boss, office.seller],
  ]);
  const owners = await run((s) => runReport(s, READY.sales_by_owner));
  expect(owners.rows.map(({ label }) => label)).toEqual(['نگار', 'نگار']);
  const mean = await run((s) => runReport(s, { ...READY.sales_by_owner, measure: 'average' }));
  expect(mean.total).toBe(owners.total / owners.counted);
});

it('shows a seller only the own numbers, and nothing without the right', async () => {
  const office = await filled();
  const { run, as, seller, businessId } = office;
  const all = await run((s) => runReport(s, READY.new_customers));
  const mine = await as(seller, (s) => runReport(s, READY.new_customers));
  expect([all.total, mine.total]).toEqual([2n, 1n]);
  await expect(as(seller, (s) => runReport(s, READY.money_in))).rejects.toThrow('access.denied');
  expect(await as(seller, (s) => datasetsFor(s))).not.toContain('payments');
  // The numbers of another business never appear, not even with its ids.
  const other = await filled();
  const strange = await other.run((s) =>
    runReport(s, { ...READY.sales_by_day, branchId: office.branchId }),
  );
  expect(strange.total).toBe(0n);
  await expect(run((s) => runReport(s, { ...READY.money_in, by: 'x"; --' }))).rejects.toThrow(
    'report.spec',
  );

  const id = await run((s) => saveReport(s, { name: 'پول', spec: READY.money_in, shared: true }));
  // Everybody finds a shared report, and still needs the right to its numbers.
  const [seen] = await as(seller, savedReports);
  expect(seen).toMatchObject({ name: 'پول', mine: false });
  await expect(as(seller, (s) => runReport(s, seen!.spec))).rejects.toThrow('access.denied');
  await expect(as(seller, (s) => dropReport(s, id))).rejects.toThrow('not_found');
  await run((s) => dropReport(s, id));
  expect(await as(seller, savedReports)).toEqual([]);

  await expect(
    as(seller, (s) => reportForFile(s, READY.new_customers, proofOf(seller))),
  ).rejects.toThrow('access.denied');
  await run((s) => reportForFile(s, READY.new_customers, proofOf(office.boss)));
  const audit = await run((s) => s.tx.auditLog.count({ where: { action: 'report.export' } }));
  expect([audit, businessId.length]).toEqual([1, 36]);
});

it('a target counts orders and invoices once, less what came back, and is told once', async () => {
  const office = await newOffice(db, owner);
  const { run, as, contactId, system, member } = office;
  const seller = await member({ role: 'seller' });
  const today = dayIn(new Date(), zone) as Day;
  const target = (amount: bigint, memberId: string | null = null) =>
    run((s) => setTarget(s, { month: today, branchId: null, memberId, amount }));
  await target(20_000_000n);
  const sold = async () => (await run((s) => targetsOf(s))).rows[0]!.sold;
  expect(await sold()).toBe(0n);

  const coat = await office.goods(10);
  const { id } = await run((s) =>
    createOrder(s, {
      contactId,
      lines: [{ variantId: coat.variantId, quantity: 2 }],
      shipping: 300_000n,
      place: true,
    }),
  );
  const order = () => run((s) => orderById(s, id));
  let { version } = await order();
  await run((s) => confirmOrder(s, { id, version }));
  expect(await sold()).toBe(20_000_000n);
  // The invoice of this order is not a second sale. One without an order is.
  const { invoiceOfOrder } = await import('@/lib/invoices/invoices');
  const paper = await run((s) => invoiceOfOrder(s, id));
  const draftId = typeof paper === 'string' ? paper : (paper as { id: string }).id;
  const at = await office.at(draftId);
  await run((s) => issueInvoice(s, at));
  expect(await sold()).toBe(20_000_000n);
  const free = await office.issued({ lines: [office.line(4_000_000n)] });
  expect(await sold()).toBe(24_000_000n);
  const { lines } = await office.read(free.id);
  const freeAt = await office.at(free.id);
  await run((s) =>
    creditInvoice(s, {
      ...freeAt,
      nonce: nonce(),
      reason: 'x',
      lines: [{ lineId: lines[0]!.id, quantity: 1 }],
    }),
  );
  expect(await sold()).toBe(20_000_000n);

  await system(targetDay);
  await system(targetDay);
  expect((await office.alerts()).filter((kind) => kind === 'target_reached')).toHaveLength(1);

  const { sendOrder, deliverOrder } = await import('@/lib/shop/orders');
  for (const step of [sendOrder, deliverOrder]) {
    ({ version } = await order());
    await run((s) => step(s, { id, version }));
  }
  const now = await order();
  await run((s) =>
    returnGoods(s, {
      id,
      version: now.version,
      nonce: nonce(),
      reason: 'x',
      restock: true,
      lines: [{ lineId: now.lines[0]!.id, quantity: 1 }],
    }),
  );
  expect(await sold()).toBe(10_000_000n);

  await target(5_000_000n, seller);
  expect((await as(seller, (s) => targetsOf(s))).rows.map(({ memberId }) => memberId)).toEqual([
    seller,
  ]);
  await expect(
    as(seller, (s) => setTarget(s, { month: today, branchId: null, memberId: seller, amount: 1n })),
  ).rejects.toThrow('access.denied');
  const { rows } = await run((s) => targetsOf(s));
  await run((s) => removeTarget(s, rows[0]!.id));
  expect((await run((s) => targetsOf(s))).rows).toHaveLength(1);
});
