import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { answerOwnTest, ownBank } from '@/lib/billing/bank';
import { checkVisit, goToBank } from '@/lib/billing/pay';
import { choosePlan, preview, refundPlan } from '@/lib/billing/plan';
import { balanceOf } from '@/lib/billing/wallet';
import { createContact } from '@/lib/crm/contacts';
import { createDeal, createPipeline, moveDeal, pipelines } from '@/lib/crm/sales';
import { completeTask, createTask } from '@/lib/crm/tasks';
import {
  openDatabase,
  openPartnerDatabase,
  openPlatform,
  type Database,
  type PlatformRole,
  type PlatformScope,
  type TenantScope,
} from '@/lib/db';
import { createCoupon, listCoupons, retireCoupon } from '@/lib/platform/product/coupons';
import { platformProofOf } from '@/lib/platform/proof';
import { claimCode, makeCode, readReferral, referralDay } from '@/lib/referral';
import { readTeam, sayThanks } from '@/lib/team';
import { partsOf } from '@/lib/time';
import { connect, urls } from '../support/database';
import { inBusiness, newBranch, newMember } from '../support/members';
import { emptyPlatform, newStaff } from '../support/platform';
import { newClient, newReseller } from '../support/reseller';

type One = { businessId: string; boss: string };
const platform = openPlatform(urls.platform, 3);
const DAY = 86_400_000;
let owner: Client;
let db: Database;
let staff: Record<PlatformRole, string>;

beforeAll(async () => {
  owner = await connect('owner');
  db = openDatabase(urls.app);
  await emptyPlatform(owner);
  staff = {
    owner: await newStaff(owner, { role: 'owner' }),
    support: await newStaff(owner, { role: 'support' }),
    finance: await newStaff(owner, { role: 'finance' }),
    technical: await newStaff(owner, { role: 'technical' }),
  };
});
afterAll(async () => {
  await emptyPlatform(owner);
  await platform.close();
  await db.close();
  await owner.end();
});

const as = <T>(role: PlatformRole, fn: (scope: PlatformScope) => Promise<T>) =>
  platform.withPlatform({ type: 'support', id: staff[role] }, fn);
const proof = (role: PlatformRole, provedNow = true) =>
  platformProofOf({
    sessionId: 's',
    staffId: staff[role],
    name: 'x',
    role,
    isEmergency: false,
    provedNow,
  });
const inside = <T>({ businessId, boss }: One, fn: (s: TenantScope) => Promise<T>, who = boss) =>
  db.withTenant({ businessId, actor: { type: 'user', id: who } }, fn);
const change = ({ businessId }: One, sql: string, more: unknown[] = []) =>
  inBusiness(owner, businessId, () => owner.query(sql, [businessId, ...more]));
async function priceOf({ tx }: TenantScope, code = 'basic') {
  return tx.planPrice.findFirstOrThrow({
    where: { plan: { code }, region: 'iran', period: 'month' },
    orderBy: { validFrom: 'desc' },
  });
}
let made = 0;
async function newCoupon(more: Partial<Parameters<typeof createCoupon>[1]> = {}) {
  made += 1;
  const code = `TEST${String(made).padStart(4, '0')}`;
  const endsAt = new Date(Date.now() + 5 * DAY);
  const input = { code, percent: 20, maxUses: 5, endsAt, planIds: [], ...more };
  return { code, id: await as('owner', (s) => createCoupon(s, input, proof('owner'))) };
}
async function buy(one: One, code = '') {
  const invoice = await inside(one, async (s) => choosePlan(s, (await priceOf(s)).id, code));
  if (invoice.kind !== 'invoice') throw new Error('not an invoice');
  return invoice.id;
}
async function pay(one: One, invoiceId: string) {
  const run = <T>(fn: (s: TenantScope) => Promise<T>) => inside(one, fn);
  const bank = ownBank(run, { NODE_ENV: 'development', CRM_SHOWCASE: 'on' })!;
  const id = crypto.randomUUID();
  await goToBank(run, bank, { invoiceId, id, title: 'test' }, (visit) => `http://test/${visit}`);
  await run((s) => answerOwnTest(s, id, 'paid'));
  return checkVisit(run, bank, id);
}
const refused = { code: 'billing.coupon' };

describe('coupons', () => {
  it('are made with a proof by the owner and the finance, and only with sensible values', async () => {
    const good = { code: 'nowruz ۱۴۰۶', percent: 15, maxUses: 3, planIds: [] };
    const input = { ...good, endsAt: new Date(Date.now() + DAY) };
    await expect(as('owner', (s) => createCoupon(s, input))).rejects.toMatchObject({
      code: 'proof.needed',
    });
    for (const role of ['support', 'technical'] as const) {
      await expect(as(role, (s) => createCoupon(s, input, proof(role)))).rejects.toMatchObject({
        code: 'access.denied',
      });
      await expect(as(role, listCoupons)).rejects.toMatchObject({ code: 'access.denied' });
    }
    const id = await as('finance', (s) => createCoupon(s, input, proof('finance')));
    const { rows } = await as('finance', listCoupons);
    expect(rows[0]).toMatchObject({ id, code: 'NOWRUZ1406', used: 0, state: 'open' });
    const wrong: [Partial<Parameters<typeof createCoupon>[1]>, string][] = [
      [{ code: 'Nowruz-1406' }, 'coupon.taken'],
      [{ code: 'AB1' }, 'coupon.code'],
      [{ code: 'FRESH01', percent: 91 }, 'coupon.percent'],
      [{ code: 'FRESH01', percent: 1.5 }, 'coupon.percent'],
      [{ code: 'FRESH01', maxUses: 0 }, 'coupon.uses'],
      [{ code: 'FRESH01', endsAt: new Date(Date.now() - DAY) }, 'coupon.end'],
      [{ code: 'FRESH01', planIds: [crypto.randomUUID()] }, 'coupon.plans'],
    ];
    for (const [more, code] of wrong)
      await expect(
        as('owner', (s) => createCoupon(s, { ...input, ...more }, proof('owner'))),
      ).rejects.toMatchObject({ code });
  });

  it('lower the first invoice only, and the next period has the full price', async () => {
    const one = await newClient(owner, null);
    const { code, id } = await newCoupon({ percent: 33 });
    const price = await inside(one, priceOf);
    const lower = price.amount - (price.amount * 33n) / 100n;
    const seen = await inside(one, (s) => preview(s, price.id, ` ${code.toLowerCase()} `));
    expect([seen.cut, seen.total]).toEqual([{ id, percent: 33 }, lower]);
    const invoice = await buy(one, code);
    const row = await inside(one, (s) =>
      s.tx.platformInvoice.findUniqueOrThrow({ where: { id: invoice } }),
    );
    expect(row).toMatchObject({ couponId: id, subtotal: lower, total: lower });
    expect(row.title).toMatchObject({ percent: 33 });
    expect(await pay(one, invoice)).toBe('paid');
    expect((await as('owner', listCoupons)).rows.find((r) => r.id === id)!.used).toBe(1);
    // What comes back is what was paid, not what the list says.
    const sub = await inside(one, (s) =>
      s.tx.subscription.findUniqueOrThrow({ where: { businessId: one.businessId } }),
    );
    expect(sub.planPriceId).toBe(price.id);
    await inside(one, (s) => refundPlan(s, invoice));
    const back = await inside(one, (s) =>
      s.tx.platformInvoice.findFirstOrThrow({ where: { kind: 'refund' } }),
    );
    expect(back.total < 0n ? -back.total : back.total).toBeLessThanOrEqual(lower);
    // Leaving and coming back gives no second discount.
    await expect(buy(one, code)).rejects.toMatchObject(refused);
  });

  it('count for their plans, their time and so many businesses only', async () => {
    const [a, b] = [await newClient(owner, null), await newClient(owner, null)];
    const single = await newCoupon({ maxUses: 1 });
    await pay(a, await buy(a, single.code));
    await expect(buy(b, single.code)).rejects.toMatchObject(refused);
    const plan = await inside(b, (s) =>
      s.tx.plan.findFirstOrThrow({
        where: { code: { notIn: ['free', 'basic'] }, retiredAt: null },
      }),
    );
    const other = await newCoupon({ planIds: [plan.id] });
    await expect(buy(b, other.code)).rejects.toMatchObject(refused);
    const gone = await newCoupon();
    await as('owner', (s) => retireCoupon(s, gone.id, proof('owner')));
    await expect(
      as('owner', (s) => retireCoupon(s, gone.id, proof('owner'))),
    ).rejects.toMatchObject({ code: 'coupon.retired' });
    await expect(buy(b, gone.code)).rejects.toMatchObject(refused);
    await expect(buy(b, "x' or true --")).rejects.toMatchObject(refused);
    // The database itself refuses a lower price without a right to it.
    const price = await inside(b, priceOf);
    const id = await buy(b);
    await expect(
      inside(
        b,
        (s) =>
          s.tx.$executeRaw`insert into "PlatformInvoice" ("businessId", kind, status, key, "planId",
          "planPriceId", title, buyer, "periodStart", "periodEnd", subtotal, credit, total, currency,
          "dueAt", "updatedAt", "couponId")
          select "businessId", kind, status, 'cheat', "planId", "planPriceId", title, buyer,
            now()::timestamptz(3), now()::timestamptz(3) + interval '30 days', 1, 0, 1, currency,
            "dueAt", now(), ${gone.id}::uuid from "PlatformInvoice" where id = ${id}::uuid`,
      ),
    ).rejects.toThrow();
    expect(price.amount).toBeGreaterThan(1n);
  });
});

describe('recommending us', () => {
  const units = async (one: One) => (await inside(one, (s) => balanceOf(s))).bought;
  const daily = (one: One) => inside(one, referralDay);
  const stateOf = async (one: One) => (await inside(one, readReferral)).given[0]?.state;
  const later = (one: One, days = 10) =>
    change(
      one,
      `update "PlatformPayment" set "verifiedAt" = "verifiedAt" - $2 * interval '1 day'
       where "businessId" = $1`,
      [days],
    );

  it('gives credit once, after a real payment and after the days of refund', async () => {
    const [giver, fresh] = [await newClient(owner, null), await newClient(owner, null)];
    const code = await inside(giver, makeCode);
    expect(await inside(giver, makeCode)).toBe(code);
    await inside(fresh, (s) => claimCode(s, code.toLowerCase()));
    await expect(inside(fresh, (s) => claimCode(s, code))).rejects.toMatchObject({
      code: 'referral.refused',
    });
    // Signed up, but nothing paid.
    await daily(fresh);
    expect([await stateOf(giver), await units(giver)]).toEqual(['waiting', 0]);
    await pay(fresh, await buy(fresh));
    await daily(fresh);
    expect([await stateOf(giver), await units(giver)]).toEqual(['waiting', 0]);
    await later(fresh);
    await Promise.all([daily(fresh), daily(fresh)]);
    await daily(fresh);
    expect([await stateOf(giver), await units(giver)]).toEqual(['earned', 200]);
  });

  it('gives nothing for the own second business, a colleague or a refund', async () => {
    const giver = await newClient(owner, null);
    const code = await inside(giver, makeCode);
    const claimAndPay = async (one: One) => {
      await inside(one, (s) => claimCode(s, code)).catch(() => {});
      await pay(one, await buy(one));
      return one;
    };
    await expect(inside(giver, (s) => claimCode(s, code))).rejects.toMatchObject({
      code: 'referral.refused',
    });
    // The same owner in a second business.
    const second = await newClient(owner, null);
    await newMember(owner, second.businessId, { role: 'owner', userId: giver.boss });
    await claimAndPay(second);
    await later(second);
    await daily(second);
    expect(await units(giver)).toBe(0);
    // It joined only after the code was written down.
    const sly = await claimAndPay(await newClient(owner, null));
    await newMember(owner, giver.businessId, { role: 'seller', userId: sly.boss });
    await later(sly);
    await daily(sly);
    expect(await units(giver)).toBe(0);
    // The money went back.
    const back = await claimAndPay(await newClient(owner, null));
    const invoice = await inside(back, (s) =>
      s.tx.platformInvoice.findFirstOrThrow({ where: { kind: 'plan', status: 'paid' } }),
    );
    await inside(back, (s) => refundPlan(s, invoice.id));
    await later(back);
    await daily(back);
    expect(await units(giver)).toBe(0);
    // Not for customers of a reseller, on either side.
    const partners = openPartnerDatabase(urls.partner);
    const seller = await newReseller(owner, partners);
    await partners.close();
    const theirs = await newClient(owner, seller.id);
    await expect(inside(theirs, makeCode)).rejects.toMatchObject({ code: 'billing.from_provider' });
    await expect(inside(theirs, (s) => claimCode(s, code))).rejects.toMatchObject({
      code: 'referral.refused',
    });
  });
});

describe('the team', () => {
  it('thanks each other, not strangers, not oneself and not without end', async () => {
    const [one, other] = [await newClient(owner, null), await newClient(owner, null)];
    const cashier = await newMember(owner, one.businessId, { role: 'cashier' });
    const gone = await newMember(owner, one.businessId, { role: 'seller', status: 'inactive' });
    const idOf = ({ businessId }: One, userId: string) =>
      inBusiness(owner, businessId, async () => {
        const { rows } = await owner.query(
          `select id::text from "Membership" where "businessId" = $1 and "userId" = $2`,
          [businessId, userId],
        );
        return rows[0].id as string;
      });
    const [boss, till, left] = [
      await idOf(one, one.boss),
      await idOf(one, cashier),
      await idOf(one, gone),
    ];
    const stranger = await idOf(other, other.boss);
    // Also somebody with the smallest rights may say thanks.
    await inside(one, (s) => sayThanks(s, { toId: boss, text: 'ممنون از كمک دیروز' }), cashier);
    const team = await inside(one, readTeam, cashier);
    expect(team.thanks[0]).toMatchObject({ text: 'ممنون از کمک دیروز' });
    expect(team.people.map(({ id }) => id)).toEqual([boss]);
    expect(team.months[0]).toMatchObject({
      customers: null,
      deals: null,
      tasks: null,
      talks: null,
    });
    expect((await inside(one, readTeam)).months[0]).toMatchObject({ customers: 0, deals: 0 });
    const say = (toId: string, text = 'خوب') =>
      inside(one, (s) => sayThanks(s, { toId, text }), cashier);
    for (const id of [till, left, stranger, 'x'])
      await expect(say(id)).rejects.toMatchObject({ code: 'team.person' });
    await expect(say(boss, '  ')).rejects.toMatchObject({ code: 'team.text' });
    await expect(say(boss, 'x'.repeat(301))).rejects.toMatchObject({ code: 'team.text' });
    for (let i = 0; i < 9; i += 1) await say(boss);
    await expect(say(boss)).rejects.toMatchObject({ code: 'team.enough' });
    expect((await inside(other, readTeam)).thanks).toEqual([]);
    await expect(inside(one, readTeam, gone)).rejects.toMatchObject({ code: 'access.denied' });
  });

  it('sees in the history only what each person may see', async () => {
    const one = await newClient(owner, null);
    const branchId = await newBranch(owner, one.businessId);
    const member = { role: 'seller' as const, branches: [branchId] };
    const [a, b] = [
      await newMember(owner, one.businessId, member),
      await newMember(owner, one.businessId, member),
    ];
    await inside(one, (s) =>
      createPipeline(s, { name: 'فروش', open: ['تازه'], won: 'موفق', lost: 'ناموفق' }),
    );
    const [flow] = await inside(one, pipelines);
    for (const [who, count] of [
      [a, 1],
      [b, 2],
    ] as const)
      for (let i = 0; i < count; i += 1)
        await inside(
          one,
          async (s) => {
            const { id: contactId } = await createContact(s, { name: `Customer ${i}`, branchId });
            const task = await createTask(s, { contactId, title: 'کار', dueAt: new Date() });
            await completeTask(s, task.id, task.version);
            await createTask(s, { contactId, title: 'باز', dueAt: new Date() });
            const deal = { contactId, title: 'فروش', pipelineId: flow!.id };
            const { id } = await createDeal(s, { ...deal, amount: '1000', currency: 'IRR' });
            const stageId = flow!.stages.find(({ state }) => state === 'won')!.id;
            await moveDeal(s, { id, version: 1, stageId });
          },
          who,
        );
    const { months } = await inside(one, readTeam);
    // A new business has only this month, and it begins on the first day of it.
    expect(months).toHaveLength(1);
    expect(partsOf(months[0]!.first, 'jalali').day).toBe(1);
    expect(months[0]).toMatchObject({ customers: 3, deals: 3, tasks: 3, talks: 0 });
    const own = (await inside(one, readTeam, a)).months[0];
    expect(own).toMatchObject({ customers: 1, deals: 1, tasks: 1, talks: null });
  });
});
