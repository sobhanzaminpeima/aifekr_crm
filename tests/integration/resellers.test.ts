import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openPartnerDatabase, type PartnerDatabase } from '@/lib/db';
import { attempt, connect, rolledBack, setTenant, urls } from '../support/database';
import { inBusiness } from '../support/members';
import { asPlatform, newClient, newReseller, type TestReseller } from '../support/reseller';

let owner: Client;
let app: Client;
let partner: Client;
let platform: Client;
let db: PartnerDatabase;
let mine: TestReseller;
let other: TestReseller;
let client: { businessId: string; boss: string };
let foreign: { businessId: string; boss: string };

beforeAll(async () => {
  [owner, app, partner, platform] = [
    await connect('owner'),
    await connect('app'),
    await connect('partner'),
    await connect('platform'),
  ];
  db = openPartnerDatabase(urls.partner);
  [mine, other] = [await newReseller(owner, db), await newReseller(owner, db)];
  [client, foreign] = [await newClient(owner, mine.id), await newClient(owner, other.id)];
});
afterAll(async () => {
  await db?.close();
  for (const one of [owner, app, partner, platform]) await one?.end();
});

const priceOf = async (code: string, period = 'month', region = 'iran') =>
  (
    await owner.query(
      `select x.id::text, x.amount from "PlanPrice" x join "Plan" p on p.id = x."planId"
       where p.code = $1 and x.period::text = $2 and x.region::text = $3 order by x."validFrom" desc limit 1`,
      [code, period, region],
    )
  ).rows[0] as { id: string; amount: string };
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);
const key = () => crypto.randomUUID();
/** The account, added up by a different path than the one of the program. */
/** Moves what this reseller bought so far to nine days ago, after the time for giving it back. */
const pastRefund = (resellerId: string) =>
  asPlatform(owner, async () => {
    const table = 'alter table "ResellerEntry"';
    await owner.query(`${table} no force row level security, disable trigger append_only`);
    await owner.query(
      `update "ResellerEntry" set "createdAt" = "createdAt" - interval '9 days' where "resellerId" = $1`,
      [resellerId],
    );
    await owner.query(`${table} force row level security, enable trigger append_only`);
  });
const ledger = async (resellerId: string) =>
  asPlatform(owner, async () => {
    await owner.query('alter table "ResellerEntry" no force row level security');
    const { rows } = await owner.query(
      `select kind, amount::text, "forBusinessId"::text as business, detail from "ResellerEntry"
       where "resellerId" = $1 order by id`,
      [resellerId],
    );
    await owner.query('alter table "ResellerEntry" force row level security');
    return rows as {
      kind: string;
      amount: string;
      business: string;
      detail: { percent?: number };
    }[];
  });
const sumOf = (rows: { amount: string }[]) =>
  rows.reduce((sum, { amount }) => sum + BigInt(amount), 0n);
const sub = (businessId: string) =>
  inBusiness(owner, businessId, async () => {
    const { rows } = await owner.query(
      `select s.status::text, p.code, s.discount, s."endsAt", s."planPriceId"::text from "Subscription" s
       join "Plan" p on p.id = s."planId" where s."businessId" = $1`,
      [businessId],
    );
    return rows[0];
  });

const TABLES = [
  'Reseller',
  'ResellerMember',
  'ResellerTerms',
  'ResellerBrand',
  'ResellerEntry',
  'ResellerInvoice',
  'ResellerPayment',
  'Mailing',
  'MailingItem',
  'PartnerThread',
  'PartnerMessage',
  'PartnerFile',
];

describe('the role crm_partner', () => {
  it('has row-level security, forced, on every table of resellers, with only known policies', async () => {
    const { rows } = await owner.query(
      `select c.relname as name, c.relrowsecurity and c.relforcerowsecurity as safe,
         array(select p.polname || ':' || array_to_string(array(select r::regrole::text from unnest(p.polroles) r), ',')
           from pg_policy p where p.polrelid = c.oid order by 1) as policies
       from pg_class c where c.relname = any ($1) order by 1`,
      [[...TABLES, 'PartnerSession']],
    );
    expect(rows.filter(({ safe }) => !safe)).toEqual([]);
    const known = {
      own: ['own_reseller:crm_partner', 'platform_works:crm_platform'],
      talk: ['of_business:crm_app', 'of_platform:crm_platform', 'of_reseller:crm_partner'],
    };
    expect(Object.fromEntries(rows.map(({ name, policies }) => [name, policies]))).toEqual({
      Mailing: known.own,
      MailingItem: ['of_mailing:-'],
      PartnerFile: known.talk,
      PartnerMessage: known.talk,
      PartnerSession: [],
      PartnerThread: known.talk,
      Reseller: known.own,
      ResellerBrand: known.own,
      ResellerEntry: known.own,
      ResellerInvoice: known.own,
      ResellerMember: known.own,
      ResellerPayment: known.own,
      ResellerTerms: known.own,
    });
  });

  it('reads no table of a business, also when it names the business itself', async () => {
    const { rows } = await owner.query(
      `select distinct c.relname as name from pg_class c join pg_attribute a on a.attrelid = c.oid
       where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace and a.attname = 'businessId'`,
    );
    expect(rows.length).toBeGreaterThan(80);
    await rolledBack(partner, async () => {
      await setTenant(partner, client.businessId);
      await partner.query(`select set_config('app.partner_token', $1, true)`, [
        mine.people.owner.hash,
      ]);
      for (const name of [...rows.map((row) => row.name), 'Business', 'User', 'Session'])
        expect(await attempt(partner, `select from "${name}"`), name).toEqual({ code: '42501' });
    });
  });

  it('sees nothing without a living session, and only its own rows with one', async () => {
    const rowsWith = (token: string) =>
      rolledBack(partner, async () => {
        await partner.query(`select set_config('app.partner_token', $1, true)`, [token]);
        const { rows } = await partner.query('select id::text from "Reseller"');
        const terms = await partner.query('select "resellerId"::text as id from "ResellerTerms"');
        const all = await partner.query('select * from partner_businesses(null, null, null, 200)');
        return [rows, terms.rows, all.rows].map((list) => list.map(({ id }) => id));
      });
    expect(await rowsWith('')).toEqual([[], [], []]);
    expect(await rowsWith('guessed')).toEqual([[], [], []]);
    expect(await rowsWith(mine.people.support.hash)).toEqual([
      [mine.id],
      [mine.id],
      [client.businessId],
    ]);
    for (const end of [
      `update "PartnerSession" set "endedAt" = now() where "tokenHash" = $1`,
      `update "PartnerSession" set "expiresAt" = now() where "tokenHash" = $1`,
      `update "PartnerSession" set "lastSeenAt" = now() - interval '31 minutes' where "tokenHash" = $1`,
      `update "Session" set "endedAt" = now(), "endReason" = 'test' where id =
         (select "sessionId" from "PartnerSession" where "tokenHash" = $1)`,
      `update "ResellerMember" set status = 'inactive' where id =
         (select "memberId" from "PartnerSession" where "tokenHash" = $1)`,
    ]) {
      const one = await newReseller(owner, db);
      const { hash } = one.people.sales;
      expect((await rowsWith(hash))[0]).toEqual([one.id]);
      await asPlatform(owner, () => owner.query(end, [hash]));
      expect(await rowsWith(hash), end).toEqual([[], [], []]);
      expect(await db.withPartner(hash, async () => 'in')).toBeNull();
    }
  });

  it('writes nothing for another reseller', async () => {
    await rolledBack(partner, async () => {
      await partner.query(`select set_config('app.partner_token', $1, true)`, [
        mine.people.owner.hash,
      ]);
      const refused = { code: '42501' };
      const thread = `insert into "PartnerThread" ("resellerId", "forBusinessId", subject)`;
      for (const sql of [
        `insert into "ResellerBrand" ("resellerId", name) values ('${other.id}', 'x')`,
        `insert into "ResellerPayment" ("resellerId", amount, currency, reference, "reportedById")
           values ('${other.id}', 1, 'IRR', 'x', uuidv7())`,
        `insert into "ResellerPayment" ("resellerId", amount, currency, reference, "reportedById", status)
           values ('${mine.id}', 1, 'IRR', 'x', uuidv7(), 'confirmed')`,
        `insert into "ResellerEntry" ("resellerId", kind, amount, currency, key, "actorId")
           values ('${mine.id}', 'payment', 1, 'IRR', 'x', 'x')`,
        `update "ResellerPayment" set status = 'confirmed'`,
        `update "ResellerTerms" set percent = 60`,
        `update "Reseller" set status = 'active'`,
        `update "ResellerMember" set role = 'owner'`,
        `insert into "Mailing" ("resellerId", target, filter, kind, title, text, "sendAt", total, "createdById", "authorName")
           values (null, 'businesses', '{}', 'service', 'x', 'x', now(), 1, 'x', 'x')`,
        `${thread} values ('${mine.id}', '${foreign.businessId}', 'x')`,
        `${thread} values ('${other.id}', '${foreign.businessId}', 'x')`,
        `${thread} values (null, '${client.businessId}', 'x')`,
      ])
        expect(await attempt(partner, sql), sql).toEqual(refused);
      expect(
        await attempt(partner, `${thread} values ('${mine.id}', '${client.businessId}', 'x')`),
      ).toEqual({ rows: 1 });
    });
  });

  it('cannot act on a business of another reseller or of us', async () => {
    const price = await priceOf('basic');
    const direct = await newClient(owner, null);
    for (const { businessId } of [foreign, direct]) {
      const refused = { code: '42501' };
      const call = (fn: Parameters<TestReseller['as']>[1]) => expect(mine.as('owner', fn));
      await call((s) =>
        s.sell({ businessId, priceId: price.id, end: inDays(30), key: key() }),
      ).rejects.toThrow('partner_denied');
      await call((s) => s.next(businessId, null, true)).rejects.toThrow('partner_denied');
      await call((s) => s.refund(businessId)).rejects.toThrow('partner_denied');
      await call((s) => s.trial(businessId, price.id)).rejects.toThrow('partner_denied');
      await call((s) => s.sellItem({ businessId, itemId: price.id, key: key() })).rejects.toThrow(
        'partner_denied',
      );
      expect(await mine.as('owner', (s) => s.businesses({ id: businessId, limit: 5 }))).toEqual([]);
      expect(refused).toBeTruthy();
      expect((await sub(businessId)).code).toBe('free');
    }
  });

  it('lets each role do only its own work', async () => {
    const price = await priceOf('basic');
    const { businessId } = await newClient(owner, mine.id);
    const sell = { businessId, priceId: price.id, end: inDays(30), key: key() };
    for (const role of ['finance', 'support'] as const)
      await expect(mine.as(role, (s) => s.sell(sell))).rejects.toThrow('partner_denied');
    for (const role of ['sales', 'support'] as const)
      await expect(mine.as(role, (s) => s.refund(businessId))).rejects.toThrow('partner_denied');
    const person = { memberId: null, phone: '+989120000001', name: 'x', active: true };
    for (const role of ['sales', 'finance', 'support'] as const)
      await expect(mine.as(role, (s) => s.staff({ ...person, role: 'sales' }))).rejects.toThrow(
        'partner_denied',
      );
    expect(await mine.as('sales', (s) => s.sell(sell))).toBe('done');
  });
});

describe('the account of a reseller', () => {
  it('sells with the discount of the day, once for each key, and the account says the same', async () => {
    const one = await newReseller(owner, db, { steps: [{ from: 3, percent: 35 }] });
    const price = await priceOf('basic');
    const list = BigInt(price.amount);
    const percents: number[] = [];
    for (let i = 0; i < 4; i++) {
      const { businessId } = await newClient(owner, one.id);
      const sell = { businessId, priceId: price.id, end: inDays(30), key: key() };
      expect(await one.as('sales', (s) => s.sell(sell))).toBe('done');
      expect(await one.as('sales', (s) => s.sell(sell))).toBe('done');
      const now = await sub(businessId);
      expect(now).toMatchObject({ status: 'active', code: 'basic' });
      percents.push(now.discount);
      // The first sale can no longer be given back: only then does it count for the next ones.
      await pastRefund(one.id);
    }
    expect(percents).toEqual([30, 30, 35, 35]);
    const rows = await ledger(one.id);
    expect(rows).toHaveLength(4);
    const wanted = -(2n * ((list * 70n) / 100n) + 2n * (list - (list * 35n) / 100n));
    expect(sumOf(rows)).toBe(wanted);
    const account = await one.as('finance', (s) => s.account());
    expect(account).toEqual({ balance: wanted, paying: 4, percent: 35, businesses: 4 });
  });

  it('takes the lower discount below the minimum, after the time to start', async () => {
    const price = await priceOf('basic');
    const discount = async (minFrom: number) => {
      const one = await newReseller(owner, db, { minBusinesses: 5, minFrom });
      const { businessId } = await newClient(owner, one.id);
      await one.as('sales', (s) =>
        s.sell({ businessId, priceId: price.id, end: inDays(30), key: key() }),
      );
      return (await sub(businessId)).discount;
    };
    expect([await discount(30), await discount(-1)]).toEqual([30, 20]);
  });

  it('gives back the unused part at an upgrade, and the whole sum at a refund', async () => {
    const one = await newReseller(owner, db);
    const { businessId } = await newClient(owner, one.id);
    const [basic, pro] = [await priceOf('basic'), await priceOf('professional')];
    const sell = (priceId: string) =>
      one.as('owner', (s) => s.sell({ businessId, priceId, end: inDays(30), key: key() }));
    expect(await sell(basic.id)).toBe('done');
    expect(await sell(pro.id)).toBe('done');
    // Smaller waits for the end of what is paid.
    expect(await sell(basic.id)).toBe('later');
    const rows = await ledger(one.id);
    expect(rows.map(({ kind }) => kind)).toEqual(['charge', 'unused', 'charge']);
    const back = BigInt(rows[1]!.amount);
    const paid = -BigInt(rows[0]!.amount);
    expect(back <= paid && back > (paid * 99n) / 100n).toBe(true);
    const cost = -BigInt(rows[2]!.amount);
    expect(await one.as('finance', (s) => s.refund(businessId))).toBe(cost);
    expect(await one.as('finance', (s) => s.refund(businessId))).toBeNull();
    expect(await sub(businessId)).toMatchObject({ status: 'ended', discount: null });
    expect(sumOf(await ledger(one.id))).toBe(back - paid);
    expect((await one.as('owner', (s) => s.account())).balance).toBe(back - paid);
  });

  it('refuses above the credit limit, also when two sales come together', async () => {
    const price = await priceOf('basic');
    const cost = BigInt(price.amount) - (BigInt(price.amount) * 30n) / 100n;
    const one = await newReseller(owner, db, { creditLimit: cost });
    const clients = [await newClient(owner, one.id), await newClient(owner, one.id)];
    const done = await Promise.all(
      clients.map(({ businessId }) =>
        one.as('sales', (s) =>
          s.sell({ businessId, priceId: price.id, end: inDays(30), key: key() }),
        ),
      ),
    );
    expect(done.toSorted()).toEqual(['done', 'limit']);
    expect(sumOf(await ledger(one.id))).toBe(-cost);
  });

  it('refuses a price of another region, a free time, and a sale without agreed terms', async () => {
    const one = await newReseller(owner, db);
    const { businessId } = await newClient(owner, one.id);
    const [iran, abroad] = [
      await priceOf('basic'),
      await priceOf('basic', 'month', 'international'),
    ];
    const sell = (priceId: string, days: number, who = one, id = businessId) =>
      who.as('owner', (s) => s.sell({ businessId: id, priceId, end: inDays(days), key: key() }));
    expect(await sell(abroad.id, 30)).toBe('price');
    expect(await sell(iran.id, 40)).toBe('period');
    expect(await sell(iran.id, -1)).toBe('period');
    const early = await newReseller(owner, db, { agreed: false });
    const its = await newClient(owner, early.id);
    expect(await sell(iran.id, 30, early, its.businessId)).toBe('terms');
    expect(await early.as('sales', (s) => s.agree(early.termsId)).catch(() => false)).toBe(false);
    expect(await early.as('owner', (s) => s.agree(early.termsId))).toBe(true);
    expect(await sell(iran.id, 30, early, its.businessId)).toBe('done');
  });

  it('is only added to, also by its owner', async () => {
    for (const table of ['ResellerEntry', 'ResellerInvoice'])
      for (const one of [owner, platform, partner])
        await rolledBack(one, async () => {
          for (const sql of [`update "${table}" set currency = 'USD'`, `delete from "${table}"`])
            expect(await attempt(one, sql), sql).toEqual({ code: '42501' });
        });
  });

  it('lets a customer of a reseller buy nothing from us', async () => {
    const price = await priceOf('basic');
    await rolledBack(app, async () => {
      await setTenant(app, client.businessId);
      expect(
        await attempt(
          app,
          `insert into "PlatformInvoice" ("businessId", kind, status, key, "planId", "planPriceId", title,
             buyer, "periodStart", "periodEnd", subtotal, total, currency, "dueAt")
           select '${client.businessId}', 'plan', 'open', 'x', x."planId", x.id, '{}', '{}',
             now()::timestamptz(3), now()::timestamptz(3) + interval '30 days', x.amount, x.amount, x.currency, now()
           from "PlanPrice" x where x.id = '${price.id}'`,
        ),
      ).toEqual({ code: '42501' });
      expect(await attempt(app, `update "Business" set "resellerId" = null`)).toEqual({
        code: '42501',
      });
    });
  });
});
