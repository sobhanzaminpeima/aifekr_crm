import { unzipSync } from 'fflate';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { requireProof } from '@/lib/accounts/proof';
import type { SignedIn } from '@/lib/accounts/session';
import { choosePlan, passTime, preview } from '@/lib/billing/plan';
import {
  openDatabase,
  openPartnerDatabase,
  type Database,
  type PartnerDatabase,
  type TenantScope,
} from '@/lib/db';
import type { Transactions } from '@/lib/files/customer';
import { privateStore, type Store } from '@/lib/files/storage';
import { makeExport, readExport, requestExport } from '@/lib/pilot/archive';
import { leaveProvider, providerOf, watchProvider } from '@/lib/resellers/provider';
import { connect, newUser, urls } from '../support/database';
import { inBusiness } from '../support/members';
import { asPlatform, newClient, newReseller, type TestReseller } from '../support/reseller';

// What happens to a customer whose reseller does not pay, does not renew, or is gone.

let owner: Client;
let partner: Client;
let app: Client;
let db: Database;
let partners: PartnerDatabase;
let store: Store;
beforeAll(async () => {
  [owner, partner, app] = [await connect('owner'), await connect('partner'), await connect('app')];
  db = openDatabase(urls.app);
  partners = openPartnerDatabase(urls.partner);
  store = privateStore();
  await store.ensureLocal();
});
afterAll(async () => {
  store.close();
  await partners.close();
  await db.close();
  for (const one of [owner, partner, app]) await one.end();
});

type One = { businessId: string; boss: string };
const DAY = 86_400_000;
const program = <T>({ businessId }: One, fn: (s: TenantScope) => Promise<T>) =>
  db.withTenant({ businessId, actor: { type: 'system', id: 'worker' } }, fn);
const boss = <T>({ businessId, boss: id }: One, fn: (s: TenantScope) => Promise<T>) =>
  db.withTenant({ businessId, actor: { type: 'user', id } }, fn);
const proved = ({ boss: userId }: One) => requireProof({ userId, provedNow: true } as SignedIn);
const change = ({ businessId }: One, sql: string) =>
  inBusiness(owner, businessId, () => owner.query(sql, [businessId]));
const priceOf = async (code: string, period = 'month') =>
  (
    await owner.query(
      `select x.id::text, x.amount::text from "PlanPrice" x join "Plan" p on p.id = x."planId"
       where p.code = $1 and x.region = 'iran' and x.period::text = $2 order by x."validFrom" desc limit 1`,
      [code, period],
    )
  ).rows[0] as { id: string; amount: string };
const state = async ({ businessId }: One) =>
  inBusiness(
    owner,
    businessId,
    async () =>
      (
        await owner.query(
          'select status::text, discount from "Subscription" where "businessId" = $1',
          [businessId],
        )
      ).rows[0],
  );
const alerts = async ({ boss: id }: One, kind: string) =>
  db.withAccounts(async (s) =>
    (await s.actAs(id)).alert.count({ where: { userId: id, kind: kind as 'welcome' } }),
  );
async function sell(house: TestReseller, code = 'basic', period = 'month') {
  const one = await newClient(owner, house.id);
  const price = await priceOf(code, period);
  const end = new Date(Date.now() + (period === 'month' ? 30 : 365) * DAY);
  const what = await house.as('owner', (s) =>
    s.sell({ businessId: one.businessId, priceId: price.id, end, key: crypto.randomUUID() }),
  );
  expect(what).toBe('done');
  return one;
}
const runOut = (one: One) =>
  change(
    one,
    `update "Subscription" set "periodStart" = now() - interval '31 days', "endsAt" = now() - interval '1 day'
     where "businessId" = $1`,
  );
const setHouse = (house: TestReseller, sql: string) =>
  asPlatform(owner, () => owner.query(`update "Reseller" set ${sql} where id = $1`, [house.id]));

describe('a customer whose reseller did not renew', () => {
  it.each([
    ['the credit limit', '', true],
    ['a reseller that is blocked', "stage = 'blocked'", false],
    ['a reseller that has gone', "status = 'ended'", false],
  ])('has the days of grace, hears it once and may come to us: %s', async (_, sql, isSmall) => {
    const { amount } = await priceOf('basic');
    const house = await newReseller(
      owner,
      partners,
      isSmall ? { creditLimit: BigInt(amount) } : {},
    );
    const one = await sell(house);
    await expect(boss(one, (s) => leaveProvider(s, proved(one)))).rejects.toThrow('provider.over');
    await runOut(one);
    if (sql) await setHouse(house, sql);
    await program(one, passTime);
    await program(one, passTime);
    await program(one, watchProvider);
    expect(await alerts(one, 'provider_released')).toBe(0);
    expect((await state(one)).status).toBe('past_due');
    expect(await alerts(one, 'provider_unpaid')).toBe(1);
    await change(
      one,
      `update "Subscription" set "graceUntil" = now() - interval '1 minute' where "businessId" = $1`,
    );
    await program(one, passTime);
    expect((await state(one)).status).toBe('ended');

    // Its data stays its own, whatever the reseller owes.
    const run: Transactions = (fn, need) =>
      db.withTenant(
        { businessId: one.businessId, actor: { type: 'user', id: one.boss } },
        fn,
        need,
      );
    await boss(one, requestExport);
    const { id } = await makeExport((fn) => program(one, fn), store, one.boss);
    expect(Object.keys(unzipSync(await readExport(run, store, id)))).toContain('data.json');

    await boss(one, (s) => leaveProvider(s, proved(one)));
    expect(await program(one, providerOf)).toBeNull();
    const made = await boss(one, async (s) => choosePlan(s, (await priceOf('basic')).id));
    expect(made.kind).toBe('invoice');
  });

  it('may also come when the reseller ended the plan', async () => {
    const one = await sell(await newReseller(owner, partners));
    await change(one, `update "Subscription" set "cancelledAt" = now() where "businessId" = $1`);
    await runOut(one);
    await program(one, passTime);
    expect((await state(one)).status).toBe('ended');
    await boss(one, (s) => leaveProvider(s, proved(one)));
    expect(await program(one, providerOf)).toBeNull();
  });

  it('hears once a month that it may leave a reseller that did not pay for long', async () => {
    const house = await newReseller(owner, partners);
    const one = await sell(house);
    await setHouse(house, "stage = 'released'");
    await program(one, watchProvider);
    await program(one, watchProvider);
    expect(await alerts(one, 'provider_released')).toBe(1);
  });

  it('keeps the paid time after coming to us: a larger plan waits for its end', async () => {
    const house = await newReseller(owner, partners);
    const one = await sell(house);
    await setHouse(house, "stage = 'released'");
    await boss(one, (s) => leaveProvider(s, proved(one)));
    const larger = await priceOf('professional');
    const seen = await boss(one, (s) => preview(s, larger.id));
    expect([seen.atOnce, seen.start]).toEqual([false, seen.sub.endsAt]);
    expect(await boss(one, (s) => choosePlan(s, larger.id))).toMatchObject({ kind: 'later' });
  });
});

describe('a reseller', () => {
  it('gets no higher discount from sales that can still be given back', async () => {
    const steps = [{ from: 3, percent: 40 }];
    const house = await newReseller(owner, partners, { steps, creditLimit: 10n ** 13n });
    const cheap = [await sell(house), await sell(house)];
    const big = await sell(house, 'professional', 'year');
    for (const { businessId } of cheap) await house.as('owner', (s) => s.refund(businessId));
    expect((await state(big)).discount).toBe(30);
  });

  it('takes nobody before the yes, and a no gives its people free', async () => {
    const house = await newReseller(owner, partners);
    await setHouse(house, "status = 'applied'");
    const stranger = await newUser(owner);
    const phone = (await owner.query('select phone from "User" where id = $1', [stranger])).rows[0]
      .phone;
    const add = { memberId: null, phone, name: 'Stranger', role: 'sales' as const, active: true };
    expect(await house.as('owner', (s) => s.staff(add))).toBe('denied');
    await setHouse(house, "status = 'refused'");
    const apply = async (userId: string) => {
      await app.query('begin');
      try {
        await app.query(`select set_config('app.user_id', $1, true)`, [userId]);
        const { rows } = await app.query(
          `select apply_reseller('Name', 'Person', 'iran', '') as id`,
        );
        return rows[0].id as string | null;
      } finally {
        await app.query('rollback');
      }
    };
    expect(await apply(house.people.owner.userId)).not.toBeNull();
  });

  it('is held to the roles of its people also by the database', async () => {
    const house = await newReseller(owner, partners);
    const run = async (role: 'owner' | 'support' | 'finance', sql: string, values: unknown[]) => {
      await partner.query('begin');
      try {
        await partner.query(`select set_config('app.partner_token', $1, true)`, [
          house.people[role].hash,
        ]);
        await partner.query(sql, values);
        return 'done';
      } catch (error) {
        return (error as { code: string }).code;
      } finally {
        await partner.query('rollback');
      }
    };
    const brand = `insert into "ResellerBrand" ("resellerId", name, domain, "domainToken", "domainProvedAt", "updatedAt")
      values ($1, 'x', 'bank.shop-example.ir', 't', $2, now())`;
    expect(await run('support', brand, [house.id, null])).toBe('42501');
    expect(await run('owner', brand, [house.id, new Date()])).toBe('42501');
    expect(await run('owner', brand, [house.id, null])).toBe('done');
    const pay = `insert into "ResellerPayment" ("resellerId", amount, currency, reference, "reportedById")
      values ($1, 5, 'IRR', 'abcd', $2)`;
    const by = house.people.support.userId;
    expect(await run('support', pay, [house.id, by])).toBe('42501');
    expect(await run('finance', pay, [house.id, by])).toBe('done');
  });
});
