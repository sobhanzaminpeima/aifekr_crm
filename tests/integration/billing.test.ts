import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';
import { openDatabase, Prisma, type Database, type TenantScope } from '@/lib/db';
import { allows, accessOf } from '@/lib/access';
import { recordOutcome, usage } from '@/lib/agents/ledger';
import { answerOwnTest, ownBank, type OwnBank } from '@/lib/billing/bank';
import { checkVisit, goToBank, recheck, reportTransfer, withdrawTransfer } from '@/lib/billing/pay';
import {
  billingOverview,
  buyItem,
  cancelPlan,
  choosePlan,
  keepPlan,
  passTime,
  pausePlan,
  prepareRenewal,
  preview,
  refundPlan,
  startTrial,
  swapSeat,
} from '@/lib/billing/plan';
import { creditMonth, placeOf } from '@/lib/billing/rules';
import { balanceOf, dispute, giveBack, openMonth, walletLines } from '@/lib/billing/wallet';
import { createContact } from '@/lib/crm/contacts';
import { createTask } from '@/lib/crm/tasks';
import { currentPlan } from '@/lib/plans/current';
import { fitPlan, limitOf, requireOpenCustomer } from '@/lib/plans/limits';
import { connect, newBusinesses, urls } from '../support/database';
import { inBusiness, newBranch, newMember, type NewMember } from '../support/members';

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

/** A business in Iran on the free plan, as somebody makes it. */
async function newCustomer() {
  const [businessId] = (await newBusinesses(owner, 1, 'iran')) as [string];
  await sql(
    businessId,
    `insert into "Subscription" ("businessId", "planId", status)
    select $1, id, 'active' from "Plan" where code = 'free'`,
  );
  const branchId = await newBranch(owner, businessId);
  const boss = await newMember(owner, businessId, { role: 'owner' });
  const as = <T>(id: string, fn: (s: TenantScope) => Promise<T>) =>
    db.withTenant({ businessId, actor: { type: 'user', id } }, fn);
  const run = <T>(fn: (s: TenantScope) => Promise<T>) => as(boss, fn);
  const bank = ownBank(run, { NODE_ENV: 'development', CRM_SHOWCASE: 'on' })!;
  const change = (text: string) => sql(businessId, text);
  /** Pays an open invoice at the test bank. */
  async function pay(invoiceId: string, answer: 'paid' | 'cancelled' = 'paid') {
    const id = await visit(invoiceId);
    await run((s) => answerOwnTest(s, id, answer));
    return { id, state: await checkVisit(run, bank, id) };
  }
  async function visit(invoiceId: string, by: OwnBank = bank) {
    const id = crypto.randomUUID();
    await goToBank(run, by, { invoiceId, id, title: 'test' }, (one) => `http://test/${one}`);
    return id;
  }
  async function buy(code: string, period: 'month' | 'year' = 'month') {
    const made = await run(async (s) => choosePlan(s, await priceOf(s, code, period)));
    if (made.kind !== 'invoice') throw new Error('not an invoice');
    return made.id;
  }
  const sub = () =>
    run((s) =>
      s.tx.subscription.findUniqueOrThrow({ where: { businessId }, include: { plan: true } }),
    );
  const member = (one: NewMember) => newMember(owner, businessId, one);
  return { businessId, branchId, boss, as, run, bank, change, pay, visit, buy, sub, member };
}
const sql = (businessId: string, text: string) =>
  inBusiness(owner, businessId, () => owner.query(text, text.includes('$1') ? [businessId] : []));
async function priceOf({ tx }: TenantScope, code: string, period: 'month' | 'year' = 'month') {
  const row = await tx.planPrice.findFirstOrThrow({
    where: { plan: { code }, region: 'iran', period },
    orderBy: { validFrom: 'desc' },
  });
  return row.id;
}
/** Lets time pass until the paid time is over for this many days, for the invoices too. */
const goBack = (days: number) =>
  `with moved as (
     select "endsAt" - (now() - interval '${days} days') as by from "Subscription"
   ), shifted as (
     update "PlatformInvoice" set "periodStart" = "periodStart" - by, "periodEnd" = "periodEnd" - by
     from moved where "periodStart" is not null
   )
   update "Subscription" set "endsAt" = "endsAt" - by, "graceUntil" = "graceUntil" - by from moved`;

describe('buying a plan', () => {
  it('changes the plan only after the bank has said that the money is there', async () => {
    const one = await newCustomer();
    const invoice = await one.buy('basic');
    expect((await one.sub()).plan.code).toBe('free');
    expect((await one.pay(invoice, 'cancelled')).state).toBe('failed');
    expect((await one.sub()).plan.code).toBe('free');
    const { id, state } = await one.pay(invoice);
    expect(state).toBe('paid');
    expect(await checkVisit(one.run, one.bank, id)).toBe('paid');
    const { plan, status, endsAt } = await one.sub();
    expect([plan.code, status]).toEqual(['basic', 'active']);
    expect(endsAt!.getTime() - Date.now()).toBeGreaterThan(28 * 86_400_000);
    const found = await one.run(billingOverview);
    expect(found.invoices).toHaveLength(1);
    expect(found.invoices[0]).toMatchObject({ status: 'paid', number: expect.any(Number) });
    const events = await one.run((s) => s.tx.subscriptionEvent.findMany());
    expect(events.map(({ kind }) => kind)).toEqual(['start']);
  });

  it('opens a paid plan also when the clock of the server was set back a little', async () => {
    const one = await newCustomer();
    const invoice = await one.buy('basic');
    await one.change(`update "PlatformInvoice" set "periodStart" = "periodStart" + interval '5 seconds',
      "periodEnd" = "periodEnd" + interval '5 seconds'`);
    expect((await one.pay(invoice)).state).toBe('paid');
    const { plan, status } = await one.sub();
    expect([plan.code, status]).toEqual(['basic', 'active']);
  });

  it('gives money that came twice back, and takes that of one visit only', async () => {
    const one = await newCustomer();
    const invoice = await one.buy('basic');
    const first = await one.visit(invoice);
    const second = await one.visit(invoice);
    for (const id of [first, second]) await one.run((s) => answerOwnTest(s, id, 'paid'));
    expect(
      await Promise.all([first, second].map((id) => checkVisit(one.run, one.bank, id))),
    ).toEqual(expect.arrayContaining(['paid']));
    const paid = await one.run((s) =>
      s.tx.platformPayment.count({ where: { status: 'verified' } }),
    );
    expect(paid).toBe(1);
    // Both were asked for, because our server fell between two steps.
    const other = await newCustomer();
    const again = await other.buy('basic');
    const [a, b] = [await other.visit(again), await other.visit(again)];
    await other.change(`update "PlatformPayment" set "askedAt" = now(), "testState" = 'paid'`);
    expect(await checkVisit(other.run, other.bank, a)).toBe('paid');
    expect(await checkVisit(other.run, other.bank, b)).toBe('excess');
    const back = await other.run((s) =>
      s.tx.platformInvoice.findMany({ where: { kind: 'refund' } }),
    );
    expect(back).toMatchObject([{ status: 'due', key: `back:${b}` }]);
    expect(await other.run((s) => s.tx.subscriptionEvent.count())).toBe(1);
  });

  it('asks again when nobody comes back, and never settles an amount that differs', async () => {
    const one = await newCustomer();
    const invoice = await one.buy('basic');
    const id = await one.visit(invoice);
    const odd: OwnBank = {
      ...one.bank,
      look: async () => 'ready',
      verify: async ({ amount }) => ({
        status: 'paid',
        amount: { ...amount, amount: amount.amount - 1n },
        receipt: 'x',
      }),
    };
    expect(await checkVisit(one.run, odd, id)).toBe('waiting');
    expect((await one.sub()).plan.code).toBe('free');
    await one.run((s) => answerOwnTest(s, id, 'paid'));
    await recheck(one.run, one.bank, id, 0);
    expect((await one.sub()).plan.code).toBe('basic');
  });

  it('lets nobody write a plan, a price, a number or credits', async () => {
    const one = await newCustomer();
    const invoice = await one.buy('basic');
    const refused = (text: string) =>
      expect(one.run((s) => s.tx.$executeRaw(Prisma.raw(text)))).rejects.toThrow(
        /permission denied|only the database|price list|no reason|not for you/,
      );
    await refused(`update "Subscription" set status = 'active'`);
    await refused(`update "Subscription" set "endsAt" = now() + interval '9 years'`);
    await refused(`update "PlatformInvoice" set status = 'paid'`);
    await refused(`update "PlatformInvoice" set total = 1`);
    await refused(`insert into "PlatformInvoice" ("businessId",kind,status,key,title,buyer,"planId",
      "planPriceId","periodStart","periodEnd",subtotal,total,currency,"dueAt")
      select "businessId",kind,status,'x',title,buyer,"planId","planPriceId","periodStart","periodEnd",
      1000,1000,currency,"dueAt" from "PlatformInvoice"`);
    await refused(`insert into "PlatformInvoice" ("businessId",kind,status,key,title,buyer,"planId",
      "planPriceId","periodStart","periodEnd",subtotal,credit,total,currency,"dueAt")
      select "businessId",kind,status,'x',title,buyer,"planId","planPriceId","periodStart","periodEnd",
      subtotal,5,subtotal-5,currency,"dueAt" from "PlatformInvoice"`);
    await refused(`insert into "WalletEntry" ("businessId",kind,bucket,units,key)
      values ('${one.businessId}','bought','bought',500,'x')`);
    await one.run((s) => reportTransfer(s, { invoiceId: invoice, code: '۱۲۳۴۵۶', note: '' }));
    await refused(`select billing_settle(id, 'x') from "PlatformPayment"`);
    await refused(`update "PlatformPayment" set status = 'verified', "verifiedAt" = now()`);
    await expect(one.visit(invoice)).rejects.toThrow('billing.payment_waits');
    await expect(one.buy('professional')).rejects.toThrow('billing.payment_waits');
  });
});

describe('changing a plan', () => {
  it('goes up at once and counts what is left', async () => {
    const one = await newCustomer();
    await one.pay(await one.buy('basic'));
    const found = await one.run(async (s) => preview(s, await priceOf(s, 'professional')));
    expect(found.atOnce).toBe(true);
    expect(found.credit).toBeGreaterThan(0n);
    expect(found.total).toBe(found.price.amount - found.credit);
    await one.pay(await one.buy('professional'));
    expect((await one.sub()).plan.code).toBe('professional');
    const invoices = await one.run((s) =>
      s.tx.platformInvoice.findMany({ where: { status: 'paid' }, orderBy: { id: 'asc' } }),
    );
    expect(invoices[0]!.endedAt).not.toBeNull();
    expect(invoices[1]!.endedAt).toBeNull();
  });

  it('goes down at the end of what is paid, and what is too much can only be read', async () => {
    const one = await newCustomer();
    await one.pay(await one.buy('professional'));
    const people: string[] = [];
    for (let n = 0; n < 4; n += 1) people.push(await one.member({ role: 'manager' }));
    await one.change(`insert into "SubscriptionLimit" ("businessId", name, value)
      values ($1, 'customers', 2)`);
    const wish = await one.run(async (s) => choosePlan(s, await priceOf(s, 'basic')));
    expect(wish.kind).toBe('later');
    const customers = [];
    for (let n = 0; n < 2; n += 1)
      customers.push(
        await one.run((s) => createContact(s, { name: `Customer ${n}`, branchId: one.branchId })),
      );
    await expect(
      one.run((s) => createContact(s, { name: 'One more', branchId: one.branchId })),
    ).rejects.toThrow('plan.customers_full');
    await one.change(`update "SubscriptionLimit" set value = 1`);
    await one.change(`insert into "SubscriptionLimit" ("businessId", name, value)
      values ($1, 'users', 3)`);
    expect(await one.run(prepareRenewal)).toBeNull();
    await one.change(`update "Subscription" set "endsAt" = now() + interval '2 days'`);
    const renewal = (await one.run(prepareRenewal))!;
    expect(await one.run(prepareRenewal)).toBeNull();
    await one.pay(renewal);
    // Paid ahead: today everything is as before.
    expect((await one.sub()).plan.code).toBe('professional');
    await one.change(goBack(0));
    expect(await one.run(passTime)).toBe('renewed');
    expect((await one.sub()).plan.code).toBe('basic');

    const access = await Promise.all(people.map((id) => one.as(id, accessOf)));
    expect(access.map((a) => a!.viewOnly)).toEqual([false, false, true, true]);
    expect(allows(access[3]!, 'customer.view')).toBe(true);
    expect(allows(access[3]!, 'customer.edit')).toBe(false);
    const task = (id: string) =>
      one.run((s) => createTask(s, { title: 'Call', contactId: id, dueAt: new Date() }));
    await task(customers[0]!.id);
    await expect(task(customers[1]!.id)).rejects.toThrow('plan.customer_locked');
    const rows = await one.run((s) => s.tx.membership.findMany({ orderBy: { createdAt: 'asc' } }));
    const idOf = (userId: string) => rows.find((row) => row.userId === userId)!.id;
    await one.run((s) => swapSeat(s, idOf(people[0]!), idOf(people[3]!)));
    expect(allows((await one.as(people[3]!, accessOf))!, 'customer.edit')).toBe(true);
    await expect(one.run((s) => swapSeat(s, idOf(one.boss), idOf(people[2]!)))).rejects.toThrow(
      'not_found',
    );
  });
});

describe('the end of the paid time', () => {
  it('waits for the money for some days, and then works as the free plan', async () => {
    const one = await newCustomer();
    await one.pay(await one.buy('basic'));
    await one.change(goBack(1));
    expect(await one.run(passTime)).toBe('past_due');
    expect((await one.run(currentPlan)).code).toBe('basic');
    const renewal = (await one.run(prepareRenewal))!;
    await one.change(goBack(8));
    expect(await one.run(passTime)).toBe('unpaid');
    expect((await one.run(currentPlan)).code).toBe('free');
    // It came too late: the plan is over, so the money is there to give back.
    const invoice = await one.run((s) =>
      s.tx.platformInvoice.findUniqueOrThrow({ where: { id: renewal } }),
    );
    expect(invoice.status).toBe('void');
  });

  it('continues without a gap when the money comes in the days of grace', async () => {
    const one = await newCustomer();
    await one.pay(await one.buy('basic'));
    await one.change(goBack(2));
    await one.run(passTime);
    const { endsAt } = await one.sub();
    await one.pay((await one.run(prepareRenewal))!);
    const after = await one.sub();
    expect(after.status).toBe('active');
    expect(after.periodStart).toEqual(endsAt);
  });

  it('is cancelled at once, can be taken back, and keeps the last paid day', async () => {
    const one = await newCustomer();
    await one.pay(await one.buy('basic'));
    const { lastDay } = await one.run((s) => cancelPlan(s));
    expect(lastDay!.getTime()).toBeGreaterThan(Date.now());
    expect((await one.run(currentPlan)).code).toBe('basic');
    await one.run(keepPlan);
    expect((await one.sub()).cancelledAt).toBeNull();
    await one.run((s) => cancelPlan(s, { reason: 'price', text: '' }));
    await one.change(goBack(0));
    expect(await one.run(prepareRenewal)).toBeNull();
    expect(await one.run(passTime)).toBe('cancelled');
    expect((await one.run(currentPlan)).code).toBe('free');
  });

  it('rests for some months at the agreed price', async () => {
    const one = await newCustomer();
    await one.pay(await one.buy('basic'));
    await one.run((s) => pausePlan(s, 2));
    await one.change(goBack(0));
    expect(await one.run(passTime)).toBe('pause');
    const { status, pausedUntil, planPriceId } = await one.sub();
    expect(status).toBe('ended');
    expect(pausedUntil!.getTime()).toBeGreaterThan(Date.now() + 50 * 86_400_000);
    expect(planPriceId).not.toBeNull();
    await one.change(`update "Subscription" set "pausedUntil" = now()`);
    expect(await one.run(passTime)).toBe('pause_over');
    expect(await one.run(passTime)).toBeNull();
    await one.pay(await one.buy('basic'));
    expect((await one.sub()).status).toBe('active');
  });

  it('gives the money back once a year, within the promised days', async () => {
    const one = await newCustomer();
    const invoice = await one.buy('basic');
    await one.pay(invoice);
    await one.run((s) => refundPlan(s, invoice));
    expect((await one.run(currentPlan)).code).toBe('free');
    const second = await one.buy('basic');
    await one.pay(second);
    await expect(one.run((s) => refundPlan(s, second))).rejects.toThrow('billing.no_refund');
    const late = await newCustomer();
    const old = await late.buy('basic');
    await late.pay(old);
    await late.change(`update "PlatformInvoice" set "paidAt" = now() - interval '8 days'`);
    await expect(late.run((s) => refundPlan(s, old))).rejects.toThrow('billing.no_refund');
  });

  it('gives one trial, and none after a payment', async () => {
    const one = await newCustomer();
    const plan = (code: string) => (s: TenantScope) =>
      s.tx.plan.findUniqueOrThrow({ where: { code } });
    const { id } = await one.run(plan('professional'));
    const ends = await one.run((s) => startTrial(s, id));
    expect(Math.round((ends.getTime() - Date.now()) / 86_400_000)).toBe(14);
    await expect(one.run((s) => startTrial(s, id))).rejects.toThrow('billing.no_trial');
    // Buying in the trial loses no day of it.
    await one.pay(await one.buy('basic'));
    expect((await one.sub()).endsAt!.getTime() - Date.now()).toBeGreaterThan(42 * 86_400_000);
    const two = await newCustomer();
    await two.run((s) => startTrial(s, id));
    await two.change(goBack(0));
    expect(await two.run(passTime)).toBe('trial_end');
    expect((await two.run(currentPlan)).code).toBe('free');
  });

  it('belongs to the owner alone', async () => {
    const one = await newCustomer();
    const manager = await one.member({ role: 'manager' });
    await expect(one.as(manager, billingOverview)).rejects.toThrow('access.denied');
    await expect(one.as(manager, (s) => cancelPlan(s))).rejects.toThrow('access.denied');
    const price = await one.run((s) => priceOf(s, 'basic'));
    await expect(one.as(manager, (s) => choosePlan(s, price))).rejects.toThrow('access.denied');
  });
});

describe('money that is counted twice or not at all', () => {
  /** A person of ours has seen the transfer. */
  async function seen(businessId: string, paymentId: string) {
    const platform = await connect('platform');
    try {
      await inBusiness(platform, businessId, () =>
        platform.query(`select billing_settle($1, '12345678')`, [paymentId]),
      );
    } finally {
      await platform.end();
    }
  }
  const refundOf = (one: Awaited<ReturnType<typeof newCustomer>>) =>
    one.run((s) => s.tx.platformInvoice.findFirstOrThrow({ where: { kind: 'refund' } }));

  it('goes back once: an order that counted on it is void', async () => {
    const one = await newCustomer();
    await one.pay(await one.buy('basic', 'year'));
    await one.change(goBack(-3));
    const ahead = (await one.run(prepareRenewal))!;
    await one.pay(ahead);
    const upgrade = await one.buy('professional', 'year');
    const visit = await one.visit(upgrade);
    await one.run((s) => refundPlan(s, ahead));
    await one.run((s) => answerOwnTest(s, visit, 'paid'));
    expect(await checkVisit(one.run, one.bank, visit)).not.toBe('paid');
    expect((await one.sub()).plan.code).toBe('basic');
    expect((await one.sub()).status).toBe('active');
    const paid = await one.run((s) =>
      s.tx.platformInvoice.findUniqueOrThrow({ where: { id: ahead } }),
    );
    expect((await refundOf(one)).total).toBe(paid.total);
    // The customer can still pay for the next period.
    expect(await one.run(prepareRenewal)).not.toBeNull();
  });

  it('is not enough when the credit of the order is gone meanwhile', async () => {
    const one = await newCustomer();
    await one.pay(await one.buy('basic', 'year'));
    const upgrade = await one.buy('professional', 'year');
    await one.change(`update "PlatformInvoice" set "endedAt" = now() where status = 'paid'`);
    expect((await one.pay(upgrade)).state).toBe('excess');
    expect((await one.sub()).plan.code).toBe('basic');
  });

  it('goes back whole after an upgrade, with what the first plan had left', async () => {
    const one = await newCustomer();
    await one.pay(await one.buy('basic', 'year'));
    const upgrade = await one.buy('professional', 'year');
    await one.pay(upgrade);
    const row = await one.run((s) =>
      s.tx.platformInvoice.findUniqueOrThrow({ where: { id: upgrade } }),
    );
    expect(row.credit).toBeGreaterThan(0n);
    const { refundable } = await one.run(billingOverview);
    expect(refundable).toMatchObject({ amount: row.total + row.credit, isAhead: false });
    await one.run((s) => refundPlan(s, upgrade));
    expect((await refundOf(one)).total).toBe(row.total + row.credit);
    expect((await one.run(currentPlan)).code).toBe('free');
  });

  it('that a person is looking for keeps its invoice when the plan ends', async () => {
    const one = await newCustomer();
    const { id } = await one.run((s) =>
      s.tx.plan.findUniqueOrThrow({ where: { code: 'professional' } }),
    );
    await one.run((s) => startTrial(s, id));
    const invoice = await one.buy('professional');
    await one.run((s) => reportTransfer(s, { invoiceId: invoice, code: '12345678', note: '' }));
    await one.change(goBack(0));
    expect(await one.run(passTime)).toBe('trial_end');
    const [payment] = await one.run((s) => s.tx.platformPayment.findMany());
    await seen(one.businessId, payment!.id);
    expect(await one.sub()).toMatchObject({ status: 'active', plan: { code: 'professional' } });
  });

  it('on its way stops nobody from leaving, and a wrong report can be taken back', async () => {
    const one = await newCustomer();
    await one.pay(await one.buy('basic'));
    const upgrade = await one.buy('professional');
    const report = () =>
      one.run((s) => reportTransfer(s, { invoiceId: upgrade, code: '12345678', note: '' }));
    await report();
    const waiting = () =>
      one.run((s) => s.tx.platformPayment.findFirstOrThrow({ where: { status: 'reported' } }));
    const { id } = await waiting();
    await one.run((s) => withdrawTransfer(s, id));
    await expect(one.run((s) => withdrawTransfer(s, id))).rejects.toThrow('crm.conflict');
    await report();
    await one.run((s) => cancelPlan(s));
    expect((await one.sub()).cancelledAt).not.toBeNull();
    // It arrives after all: it goes back, and the cancellation stays.
    await seen(one.businessId, (await waiting()).id);
    expect((await one.sub()).cancelledAt).not.toBeNull();
    expect((await refundOf(one)).status).toBe('due');
  });

  it('a wished plan that we do not sell any more leaves the present one', async () => {
    const one = await newCustomer();
    await one.pay(await one.buy('professional'));
    await one.run(async (s) => choosePlan(s, await priceOf(s, 'basic')));
    await one.change(goBack(-3));
    const retire = (to: string) =>
      owner.query(`update "Plan" set "retiredAt" = ${to} where code = 'basic'`);
    await retire('now()');
    try {
      const renewal = (await one.run(prepareRenewal))!;
      const row = await one.run((s) =>
        s.tx.platformInvoice.findUniqueOrThrow({
          where: { id: renewal },
        }),
      );
      expect(row.planId).toBe((await one.sub()).planId);
      expect((await one.sub()).plan.code).toBe('professional');
      expect((await one.sub()).nextPriceId).toBeNull();
    } finally {
      await retire('null');
    }
  });

  it('places and customers above the plan come free when others go', async () => {
    const one = await newCustomer();
    await one.change(
      `insert into "SubscriptionLimit" ("businessId", name, value) values ($1, 'users', 2)`,
    );
    const first = await one.member({ role: 'manager' });
    const second = await one.member({ role: 'manager' });
    await one.run(fitPlan);
    expect((await one.as(second, accessOf))!.viewOnly).toBe(true);
    await one.change(`update "Membership" set status = 'inactive' where "userId" = '${first}'`);
    await one.run(fitPlan);
    expect((await one.as(second, accessOf))!.viewOnly).toBe(false);

    const make = (name: string) =>
      one.run((s) => createContact(s, { name, branchId: one.branchId }));
    const rows = [await make('a'), await make('b'), await make('c')];
    await one.change(
      `insert into "SubscriptionLimit" ("businessId", name, value) values ($1, 'customers', 2)`,
    );
    await one.run(fitPlan);
    const open = (id: string) => one.run((s) => requireOpenCustomer(s, id));
    await expect(open(rows[2]!.id)).rejects.toThrow('plan.customer_locked');
    await one.change(`update "Contact" set "deletedAt" = now() where id = '${rows[0]!.id}'`);
    await open(rows[2]!.id);
  });
});

describe('the credits', () => {
  /** Charges one solved conversation. */
  async function solve(one: Awaited<ReturnType<typeof newCustomer>>) {
    const issue = crypto.randomUUID();
    const say = (kind: 'answered' | 'confirmed' | 'handed') =>
      one.run((s) => recordOutcome(s, { eventKey: `${issue}:${kind}`, issue, kind }));
    await say('answered');
    const row = await say('confirmed');
    return { row, say };
  }
  const sum = (s: TenantScope) =>
    s.tx.walletEntry.aggregate({ _sum: { units: true } }).then(({ _sum }) => _sum.units ?? 0);

  it('come once a month, are charged once, and come back after a reversal', async () => {
    const one = await newCustomer();
    await one.run(openMonth);
    await one.run(openMonth);
    expect(await one.run(balanceOf)).toEqual({ included: 50, bought: 0, isOpen: false });
    const { say } = await solve(one);
    await say('confirmed');
    expect((await one.run(balanceOf)).included).toBe(49);
    await say('handed');
    await say('handed');
    expect((await one.run(balanceOf)).included).toBe(50);
    const { used, credit } = await one.run(usage);
    // The ledger of the events and the wallet say the same.
    expect([used, credit.included]).toEqual([0, 50]);
  });

  it('are bought, are used last, and stop the assistants at zero', async () => {
    const one = await newCustomer();
    await one.change(
      `insert into "SubscriptionLimit" ("businessId", name, value) values ($1, 'credits', 1)`,
    );
    await solve(one);
    await expect(solve(one)).rejects.toThrow('agent.limit');
    expect((await one.run(usage)).full).toBe(true);
    const item = await one.run((s) =>
      s.tx.saleItem.findFirstOrThrow({ where: { region: 'iran', units: 200 } }),
    );
    const invoice = await one.run((s) => buyItem(s, item.id));
    expect(await one.run((s) => buyItem(s, item.id))).toEqual(invoice);
    const { id } = await one.pay(invoice.id);
    await checkVisit(one.run, one.bank, id);
    expect(await one.run(balanceOf)).toMatchObject({ included: 0, bought: 200 });
    await solve(one);
    expect(await one.run(balanceOf)).toMatchObject({ included: 0, bought: 199 });
    const paid = await one.run((s) =>
      s.tx.platformInvoice.aggregate({ where: { status: 'paid' }, _sum: { units: true } }),
    );
    // What came in, minus the two charges.
    expect(await one.run(sum)).toBe(1 + paid._sum.units! - 2);
  });

  it('end with the month, and a larger plan adds the difference', async () => {
    const one = await newCustomer();
    await one.run(openMonth);
    await one.pay(await one.buy('basic'));
    await one.run(openMonth);
    expect((await one.run(balanceOf)).included).toBe(200);
    await expect(
      one.run((s) => s.tx.$queryRaw`select wallet_month('1300-01')::text`),
    ).rejects.toThrow('not a new month');
    await one.run((s) => s.tx.$queryRaw`select wallet_month('1499-01')::text`);
    expect((await one.run(balanceOf)).included).toBe(200);
    expect(creditMonth(new Date('2026-12-26T00:00:00Z'), placeOf('iran'))).toBe('1405-10');
  });

  it('show every unit, and a unit can be disputed once', async () => {
    const one = await newCustomer();
    const { row } = await solve(one);
    const { rows } = await one.run((s) => walletLines(s));
    expect(rows.map(({ kind }) => kind)).toEqual(['charge', 'included']);
    expect(rows[0]!.credit!.kind).toBe('confirmed');
    await one.run((s) => dispute(s, { creditId: row.id, reason: 'مشتری راضی نبود' }));
    await expect(
      one.run((s) => dispute(s, { creditId: row.id, reason: 'مشتری راضی نبود' })),
    ).rejects.toThrow('billing.disputed');
    expect(await one.run((s) => giveBack(s, row.id))).toBe(true);
    expect(await one.run((s) => giveBack(s, row.id))).toBe(false);
  });

  it('without a cap touch nothing that was bought, and survive many reversals', async () => {
    const one = await newCustomer();
    const item = await one.run((s) =>
      s.tx.saleItem.findFirstOrThrow({ where: { region: 'iran', units: 200 } }),
    );
    await one.pay((await one.run((s) => buyItem(s, item.id))).id);
    await one.change(
      `insert into "SubscriptionLimit" ("businessId", name, value) values ($1, 'credits', null)`,
    );
    const rows = [await solve(one), await solve(one), await solve(one)];
    expect((await one.run(balanceOf)).bought).toBe(200);
    const open = () => one.run((s) => s.tx.$queryRaw`select wallet_month('1499-01')::text`);
    await open();
    for (const { row } of rows) {
      await one.run((s) => giveBack(s, row.id));
      await open();
    }
    // The plan gets a cap in the middle of the month: it begins with its whole share.
    await one.change(`delete from "SubscriptionLimit"`);
    await open();
    expect(await one.run(balanceOf)).toMatchObject({ included: 50, bought: 200 });
  });

  it('have no end where the plan has none, and that is no debt later', async () => {
    const one = await newCustomer();
    await one.change(
      `insert into "SubscriptionLimit" ("businessId", name, value) values ($1, 'credits', null)`,
    );
    await solve(one);
    expect((await one.run(usage)).full).toBe(false);
    await one.change(`delete from "SubscriptionLimit"`);
    await one.run((s) => s.tx.$queryRaw`select wallet_month('1499-01')::text`);
    expect((await one.run(balanceOf)).included).toBe(50);
    expect(await one.run((s) => limitOf(s, 'credits'))).toBe(50);
  });
});
