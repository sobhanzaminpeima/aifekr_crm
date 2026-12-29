import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { recordOutcome } from '@/lib/agents/ledger';
import { buyItem, choosePlan, refundPlan } from '@/lib/billing/plan';
import { reportTransfer } from '@/lib/billing/pay';
import { balanceOf, dispute } from '@/lib/billing/wallet';
import {
  openDatabase,
  openPartnerDatabase,
  openPlatform,
  type Database,
  type PartnerDatabase,
  type PlatformRole,
  type PlatformScope,
  type TenantScope,
} from '@/lib/db';
import { changePlan, setLimit } from '@/lib/platform/business/plan';
import {
  addItem,
  askLargeRefund,
  confirmPayment,
  decideDispute,
  markReturned,
  readDisputes,
  readMoney,
  readRules,
  refusePayment,
  retireItem,
  saveRules,
} from '@/lib/platform/money';
import { platformProofOf } from '@/lib/platform/proof';
import { connect, newBusinesses, urls } from '../support/database';
import { inBusiness, newBranch, newMember } from '../support/members';
import { emptyPlatform, newStaff } from '../support/platform';
import { newClient, newReseller } from '../support/reseller';

const platform = openPlatform(urls.platform, 4);
let owner: Client;
let db: Database;
let partners: PartnerDatabase;
let staff: Record<PlatformRole, string>;

beforeAll(async () => {
  owner = await connect('owner');
  db = openDatabase(urls.app);
  partners = openPartnerDatabase(urls.partner);
});
beforeEach(async () => {
  await emptyPlatform(owner);
  await owner.query(`delete from "PlatformSetting" where name = 'billing.rules'`);
  staff = {
    owner: await newStaff(owner, { role: 'owner' }),
    support: await newStaff(owner, { role: 'support' }),
    finance: await newStaff(owner, { role: 'finance' }),
    technical: await newStaff(owner, { role: 'technical' }),
  };
});
afterAll(async () => {
  await owner.query(`delete from "PlatformSetting" where name = 'billing.rules'`);
  await emptyPlatform(owner);
  await platform.close();
  await partners.close();
  await db.close();
  await owner.end();
});

const as = <T>(role: PlatformRole, fn: (scope: PlatformScope) => Promise<T>) =>
  platform.withPlatform({ type: 'support', id: staff[role] }, fn);
const proofOf = (role: PlatformRole) =>
  platformProofOf({
    sessionId: 's',
    staffId: staff[role],
    name: 'x',
    role,
    isEmergency: false,
    provedNow: true,
  });

async function customer() {
  const [businessId] = (await newBusinesses(owner, 1, 'iran')) as [string];
  await inBusiness(owner, businessId, () =>
    owner.query(
      `insert into "Subscription" ("businessId", "planId", status)
       select $1, id, 'active' from "Plan" where code = 'free'`,
      [businessId],
    ),
  );
  const branchId = await newBranch(owner, businessId);
  const boss = await newMember(owner, businessId, { role: 'owner' });
  const run = <T>(fn: (s: TenantScope) => Promise<T>) =>
    db.withTenant({ businessId, actor: { type: 'user', id: boss } }, fn);
  const price = (code: string, period: 'month' | 'year' = 'month') =>
    run(({ tx }) =>
      tx.planPrice.findFirstOrThrow({
        where: { plan: { code }, region: 'iran', period },
        orderBy: { validFrom: 'desc' },
      }),
    );
  /** Orders a plan and says that a transfer was made. */
  async function transfer(code: string, period: 'month' | 'year' = 'month') {
    const { id: priceId } = await price(code, period);
    const made = await run((s) => choosePlan(s, priceId));
    if (made.kind !== 'invoice') throw new Error('no invoice');
    await run((s) => reportTransfer(s, { invoiceId: made.id, code: '123456', note: '' }));
    const payment = await run(({ tx }) =>
      tx.platformPayment.findFirstOrThrow({ where: { invoiceId: made.id } }),
    );
    return { invoiceId: made.id, id: payment.id };
  }
  const sub = () => run(({ tx }) => tx.subscription.findUniqueOrThrow({ where: { businessId } }));
  const invoice = (id: string) =>
    run(({ tx }) => tx.platformInvoice.findUniqueOrThrow({ where: { id } }));
  const alerts = () =>
    db.withAccounts(async ({ actAs }) =>
      (await (await actAs(boss)).alert.findMany({ where: { userId: boss } })).map(
        ({ kind }) => kind,
      ),
    );
  return { businessId, branchId, boss, run, price, transfer, sub, invoice, alerts };
}
const totalOf = (rows: readonly { currency: string; amount: bigint }[]) =>
  rows.find(({ currency }) => currency === 'IRR')?.amount ?? 0n;

describe('a transfer', () => {
  it('starts the plan after somebody of ours has seen it, once, and with a proof', async () => {
    const one = await customer();
    const { id, invoiceId } = await one.transfer('basic');
    await expect(as('finance', (s) => confirmPayment(s, { id, receipt: '' }))).rejects.toThrow(
      'proof.needed',
    );
    for (const role of ['support', 'technical'] as const)
      await expect(
        as(role, (s) => confirmPayment(s, { id, receipt: '' }, proofOf(role))),
      ).rejects.toThrow('access.denied');
    const before = await as('finance', readMoney);
    expect(before.waiting.map((row) => row.id)).toContain(id);
    const both = await Promise.allSettled(
      (['finance', 'owner'] as const).map((role) =>
        as(role, (s) => confirmPayment(s, { id, receipt: '' }, proofOf(role))),
      ),
    );
    expect(both.map(({ status }) => status).toSorted()).toEqual(['fulfilled', 'rejected']);
    expect((await one.invoice(invoiceId)).status).toBe('paid');
    const { amount, planId } = await one.price('basic');
    expect((await one.sub()).planId).toBe(planId);
    expect(await one.alerts()).toContain('plan_paid');
    const after = await as('finance', readMoney);
    expect(totalOf(after.got) - totalOf(before.got)).toBe(amount);
    expect(totalOf(after.monthly) - totalOf(before.monthly)).toBe(amount);
    expect(after.waiting.map((row) => row.id)).not.toContain(id);
  });

  it('that is not there leaves the bill open, and the owner reads why', async () => {
    const one = await customer();
    const { id, invoiceId } = await one.transfer('basic');
    await as('finance', (s) =>
      refusePayment(s, { id, reason: 'در حساب ما نیست' }, proofOf('finance')),
    );
    expect((await one.invoice(invoiceId)).status).toBe('open');
    expect(await one.alerts()).toContain('plan_transfer_refused');
    await expect(
      as('finance', (s) => confirmPayment(s, { id, receipt: '' }, proofOf('finance'))),
    ).rejects.toThrow('money.over');
    // The owner can say it again, with the right number.
    await one.run((s) => reportTransfer(s, { invoiceId, code: '654321', note: '' }));
  });
});

describe('money that goes back', () => {
  it('is written down with a trace, and a large sum needs a second person', async () => {
    const [small, large] = [await customer(), await customer()];
    const refundOf = async (one: typeof small, period: 'month' | 'year') => {
      const { id, invoiceId } = await one.transfer('basic', period);
      await as('finance', (s) => confirmPayment(s, { id, receipt: '' }, proofOf('finance')));
      await one.run((s) => refundPlan(s, invoiceId));
      const row = await one.run(({ tx }) =>
        tx.platformInvoice.findFirstOrThrow({ where: { sourceId: invoiceId, kind: 'refund' } }),
      );
      return row.id;
    };
    const id = await refundOf(small, 'month');
    await expect(
      as('finance', (s) => markReturned(s, { id, trace: '1' }, proofOf('finance'))),
    ).rejects.toThrow('money.receipt');
    const before = await as('finance', readMoney);
    await as('finance', (s) => markReturned(s, { id, trace: '9988' }, proofOf('finance')));
    await expect(
      as('finance', (s) => markReturned(s, { id, trace: '9988' }, proofOf('finance'))),
    ).rejects.toThrow('money.over');
    expect((await small.invoice(id)).status).toBe('returned');
    const { amount } = await small.price('basic');
    const after = await as('finance', readMoney);
    expect(totalOf(before.got) - totalOf(after.got)).toBe(amount);

    const big = await refundOf(large, 'year');
    // The sum of a year is made large by the owner of the tables, for this test alone.
    await owner.query('begin');
    await owner.query("select set_config('app.tenant_id', $1, true)", [large.businessId]);
    await owner.query(
      `update "PlatformInvoice" set subtotal = 600000000, total = 600000000 where id = $1`,
      [big],
    );
    await owner.query('commit');
    await expect(
      as('finance', (s) => markReturned(s, { id: big, trace: '7766' }, proofOf('finance'))),
    ).rejects.toThrow('approval.needed');
    await as('finance', (s) =>
      askLargeRefund(s, { id: big, reason: 'برگشت سالانه' }, proofOf('finance')),
    );
    const row = (await as('finance', readMoney)).refunds.find((one) => one.id === big);
    expect(row?.step).toBe('waiting');
  });
});

describe('a plan that we change by hand', () => {
  it('ends open bills, is counted, and fits the people', async () => {
    const one = await customer();
    const { id: priceId, planId } = await one.price('professional');
    const made = await one.run((s) => choosePlan(s, priceId));
    if (made.kind !== 'invoice') throw new Error('no invoice');
    const { planId: basic, amount } = await one.price('basic');
    for (let i = 0; i < 3; i += 1) await newMember(owner, one.businessId, { role: 'seller' });
    const change = (to: string, price: 'month' | 'none') =>
      as('owner', (s) =>
        changePlan(
          s,
          { id: one.businessId, planId: to, price, reason: 'توافق تلفنی' },
          proofOf('owner'),
        ),
      );
    await change(planId, 'month');
    expect((await one.invoice(made.id)).status).toBe('void');
    await change(basic, 'month');
    const looking = () => one.run(({ tx }) => tx.membership.count({ where: { viewOnly: true } }));
    expect(await looking()).toBe(1);
    await as('owner', (s) =>
      setLimit(
        s,
        { id: one.businessId, name: 'users', value: 9, reason: 'توافق تلفنی' },
        proofOf('owner'),
      ),
    );
    expect(await looking()).toBe(0);
    const events = await one.run(({ tx }) =>
      tx.subscriptionEvent.findMany({ orderBy: { id: 'desc' } }),
    );
    expect(events[0]).toMatchObject({ kind: 'staff', monthly: amount, reason: 'توافق تلفنی' });
  });

  it('counts who left, and the share of what was there', async () => {
    const one = await customer();
    const { planId, amount } = await one.price('basic');
    const change = (status: 'ended') =>
      as('owner', (s) =>
        changePlan(
          s,
          { id: one.businessId, planId, price: 'month', status, reason: 'آزمون' },
          proofOf('owner'),
        ),
      );
    // It has been a customer for longer than this month: there is no event of its start.
    const { id: priceId } = await one.price('basic');
    await inBusiness(owner, one.businessId, () =>
      owner.query('update "Subscription" set "planId" = $1, "planPriceId" = $2', [planId, priceId]),
    );
    const before = await as('finance', readMoney);
    await change('ended');
    const after = await as('finance', readMoney);
    expect(after.lost - before.lost).toBe(1);
    expect(totalOf(after.churn) - totalOf(before.churn)).toBe(amount);
    const small = before.churn.find(({ currency }) => currency === 'IRR')?.percent ?? 0;
    const row = after.churn.find(({ currency }) => currency === 'IRR')!;
    expect(row.percent).toBeGreaterThan(small);
    expect(row.percent).toBeLessThanOrEqual(100);

    // Whoever comes in this month changes nothing of what was there at its start, also when a
    // reseller keeps a discount.
    const house = await newReseller(owner, partners, { creditLimit: 10n ** 13n });
    const { rows: prices } = await owner.query(`select x.id::text from "PlanPrice" x
      join "Plan" p on p.id = x."planId" where p.code = 'professional' and x.region = 'iran' and x.period = 'month'`);
    for (let i = 0; i < 20; i += 1) {
      const next = await newClient(owner, house.id);
      const end = new Date(Date.now() + 30 * 86_400_000);
      const wish = { businessId: next.businessId, priceId: prices[0].id, end, key: randomUUID() };
      expect(await house.as('owner', (s) => s.sell(wish))).toBe('done');
    }
    const later = (await as('finance', readMoney)).churn;
    expect(later.find(({ currency }) => currency === 'IRR')!.percent).toBe(row.percent);
    // Neither does whoever came and left within the same month.
    const short = await customer();
    for (const status of ['active', 'ended'] as const)
      await as('owner', (s) =>
        changePlan(
          s,
          { id: short.businessId, planId, price: 'month', status, reason: 'آزمون' },
          proofOf('owner'),
        ),
      );
    const last = await as('finance', readMoney);
    expect(last.lost - after.lost).toBe(1);
    expect(last.churn.find(({ currency }) => currency === 'IRR')!.percent).toBe(row.percent);
  });
});

describe('an objection', () => {
  it('gives the unit back once when we agree, with an answer to the owner', async () => {
    const one = await customer();
    const issue = crypto.randomUUID();
    const say = (kind: 'answered' | 'confirmed') =>
      one.run((s) => recordOutcome(s, { eventKey: `${issue}:${kind}`, issue, kind }));
    await say('answered');
    const { id: creditId } = await say('confirmed');
    const before = await one.run(balanceOf);
    await one.run((s) => dispute(s, { creditId, reason: 'پاسخ درست نبود' }));
    const open = (await as('support', readDisputes)).find(
      ({ business }) => business.id === one.businessId,
    )!;
    expect(open.reason).toBe('پاسخ درست نبود');
    await expect(
      as('technical', (s) =>
        decideDispute(s, { id: open.id, yes: true, reason: 'بله' }, proofOf('technical')),
      ),
    ).rejects.toThrow('access.denied');
    const decide = () =>
      as('support', (s) =>
        decideDispute(s, { id: open.id, yes: true, reason: 'حق با شماست' }, proofOf('support')),
      );
    await decide();
    await expect(decide()).rejects.toThrow('money.over');
    const after = await one.run(balanceOf);
    expect(after.included + after.bought).toBe(before.included + before.bought + 1);
    expect(await one.alerts()).toContain('credit_dispute_decided');
  });
});

describe('what we sell and promise', () => {
  it('is changed by the owner of the platform alone', async () => {
    const one = await customer();
    const rules = { graceDays: 3, trialDays: 10, refundDays: 5, noticeDays: 5 };
    await expect(as('finance', (s) => saveRules(s, rules, proofOf('finance')))).rejects.toThrow(
      'access.denied',
    );
    await expect(
      as('owner', (s) => saveRules(s, { ...rules, graceDays: 0 }, proofOf('owner'))),
    ).rejects.toThrow('money.rules');
    await as('owner', (s) => saveRules(s, rules, proofOf('owner')));
    expect((await as('finance', readRules)).rules).toEqual(rules);
    const thing = {
      kind: 'credit' as const,
      nameFa: '۵۰ واحد',
      nameEn: '50 units',
      units: 50,
      currency: 'IRR',
      amount: 1_000_000n,
    };
    await expect(
      as('owner', (s) => addItem(s, { ...thing, units: 0 }, proofOf('owner'))),
    ).rejects.toThrow('money.item');
    const id = await as('owner', (s) => addItem(s, thing, proofOf('owner')));
    const bill = await one.run((s) => buyItem(s, id));
    await as('owner', (s) => retireItem(s, id, proofOf('owner')));
    await expect(one.run((s) => buyItem(s, id))).rejects.toThrow();
    expect((await one.invoice(bill.id)).status).toBe('open');
  });
});
