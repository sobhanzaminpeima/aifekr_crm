import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { openPlatform, type PlatformRole, type PlatformScope } from '@/lib/db';
import { adviserDay, questions, readBriefs } from '@/lib/platform/adviser';
import { readHome } from '@/lib/platform/home';
import { connect, urls } from '../support/database';
import { inBusiness, newMember } from '../support/members';
import { emptyPlatform, newStaff } from '../support/platform';
import { newClient } from '../support/reseller';

type One = { businessId: string; boss: string };
const platform = openPlatform(urls.platform, 3);
let owner: Client;
let redMonthly: bigint;
let staff: Record<PlatformRole, string>;
let [red, full, dear, cheap, spent]: [One, One, One, One, One] = Array(5) as never;

const as = <T>(role: PlatformRole, fn: (scope: PlatformScope) => Promise<T>) =>
  platform.withPlatform({ type: 'support', id: staff[role] }, fn);
const change = ({ businessId }: One, sql: string, more: unknown[] = []) =>
  inBusiness(owner, businessId, () => owner.query(sql, [businessId, ...more]));
// Long ago, so that the money of this month in other tests stays as it is.
const pays = (one: One, monthly: bigint) =>
  change(
    one,
    `insert into "SubscriptionEvent" ("businessId", kind, "planId", monthly, before, currency, "createdAt")
     select $1, 'start', id, $2, 0, 'IRR', now() - interval '60 days' from "Plan" where code = 'basic'`,
    [monthly],
  );
const run = (one: One, cost: number, ago = '1 minute') =>
  change(
    one,
    `insert into "AgentRun" ("businessId", "userId", agent, model, "eventKey", outcome, cost, "createdAt", "updatedAt")
     values ($1, $2, 'support', 'test', gen_random_uuid()::text, 'answered', $3, now() - $4::interval, now())`,
    [one.boss, cost, ago],
  );

beforeAll(async () => {
  owner = await connect('owner');
  await emptyPlatform(owner);
  // The real worker in another test may have written the brief of today.
  await owner.query(`delete from "PlatformBrief" where kind = 'adviser'`);
  staff = {
    owner: await newStaff(owner, { role: 'owner' }),
    support: await newStaff(owner, { role: 'support' }),
    finance: await newStaff(owner, { role: 'finance' }),
    technical: await newStaff(owner, { role: 'technical' }),
  };
  const made: One[] = [];
  for (let i = 0; i < 5; i += 1) made.push(await newClient(owner, null));
  [red, full, dear, cheap, spent] = made as [One, One, One, One, One];
  const health = {
    colour: 'red',
    reasons: ['nobody_active'],
    activeDays: 0,
    waiting: 0,
    answered: 0,
    approvals: 0,
  };
  await change(
    red,
    `insert into "BusinessSignal" ("businessId", kind, day, data) values ($1, 'health', current_date, $2)`,
    [JSON.stringify(health)],
  );
  // The brief interleaves regions and shows ten rows. Earlier suites can leave
  // more than five red Iranian businesses. Give this fixture a unique first rank.
  const [prior] = await as(
    'owner',
    ({ tx }) => tx.$queryRaw<{ highest: bigint }[]>`
    select coalesce(max(e.monthly), 0)::bigint as highest
    from "SubscriptionEvent" e join "Business" b on b.id = e."businessId"
    where b.region = 'iran'`,
  );
  redMonthly = prior!.highest + 7_000_000n;
  await pays(red, redMonthly);
  // Four of five people of its own limit.
  for (let i = 0; i < 3; i += 1) await newMember(owner, full.businessId, { role: 'seller' });
  await change(
    full,
    `insert into "SubscriptionLimit" ("businessId", name, value, "updatedAt") values ($1, 'users', 5, now())`,
  );
  await pays(dear, 1_000n);
  await run(dear, 1_500);
  await run(dear, 400, '20 days');
  await pays(cheap, 1_000n);
  await run(cheap, 900);
  // Its cost is older than what the question looks at.
  await run(spent, 9_000, '40 days');
});
afterAll(async () => {
  await owner.query(`delete from "OperationIncident" where key = 'disk_low'`);
  await emptyPlatform(owner);
  await platform.close();
  await owner.end();
});

it('the adviser gives the same numbers as a second, independent question', async () => {
  const brief = await as('owner', questions);
  // The other way to ask: one business at a time, as the owner of the database.
  const ids = (
    await as('owner', (s) =>
      s.tx.business.findMany({ select: { id: true, status: true, region: true } }),
    )
  )
    .filter(({ status, region }) => status === 'active' && region === 'iran')
    .map(({ id }) => id);
  const expected: { id: string; cost: string; monthly: string }[] = [];
  for (const id of ids) {
    const { rows } = await change(
      { businessId: id, boss: '' },
      `select (select coalesce(sum(cost), 0)::text from "AgentRun" where "businessId" = $1
          and "createdAt" >= (date_trunc('day', now() at time zone 'Asia/Tehran') - interval '30 days') at time zone 'Asia/Tehran') as cost,
        coalesce((select monthly::text from "SubscriptionEvent" where "businessId" = $1
          order by "createdAt" desc, id desc limit 1), '0') as monthly`,
    );
    if (BigInt(rows[0].cost) > BigInt(rows[0].monthly)) expected.push({ id, ...rows[0] });
  }
  const loss = (row: { cost: string; monthly: string }) => Number(row.cost) - Number(row.monthly);
  expect(brief.costly.map(loss)).toEqual(
    expected
      .map(loss)
      .toSorted((a, b) => b - a)
      .slice(0, 10),
  );
  expect(brief.costly).toContainEqual({ id: dear.businessId, cost: '1900', monthly: '1000' });
  expect(brief.costly.map(({ id }) => id)).not.toContain(cheap.businessId);
  expect(brief.costly.map(({ id }) => id)).not.toContain(spent.businessId);
  expect(brief.leaving).toContainEqual({
    id: red.businessId,
    monthly: redMonthly.toString(),
    reasons: ['nobody_active'],
  });
  expect(brief.upgrade).toContainEqual({ id: full.businessId, what: 'users', used: 4, limit: 5 });
});

it('the brief comes once a day, not before the morning, and changes nothing else', async () => {
  const counts = async () => {
    const { rows } = await owner.query(
      `select (select count(*) from "PlatformAuditLog") || ' ' || (select count(*) from "CareTouch")
        || ' ' || (select count(*) from "PlatformAlert") as n`,
    );
    return rows[0].n as string;
  };
  const before = await counts();
  const day = new Date().toISOString().slice(0, 10);
  // 05:00 and 09:00 in Tehran.
  expect(await adviserDay(platform, new Date(`${day}T01:30:00Z`))).toBe(false);
  expect(await adviserDay(platform, new Date(`${day}T05:30:00Z`))).toBe(true);
  expect(await adviserDay(platform, new Date(`${day}T06:30:00Z`))).toBe(false);
  expect(await counts()).toBe(before);
  const { briefs, names } = await as('owner', readBriefs);
  expect(briefs).toHaveLength(1);
  expect(briefs[0]!.day).toBe(day);
  expect(names.get(dear.businessId)).toBeDefined();
  for (const role of ['support', 'finance', 'technical'] as const)
    await expect(as(role, readBriefs)).rejects.toMatchObject({ code: 'access.denied' });
});

it('the home shows first what is broken, and to each role only its own part', async () => {
  await owner.query(
    `insert into "OperationIncident" (key) values ('disk_low') on conflict do nothing`,
  );
  await change(
    dear,
    `update "Subscription" set status = 'trial', "endsAt" = now() + interval '3 days' where "businessId" = $1`,
  );
  const home = await as('owner', readHome);
  expect(home.needs[0]).toMatchObject({ name: 'incidents', urgent: true });
  expect(home.needs.find(({ name }) => name === 'trials')!.count).toBeGreaterThanOrEqual(1);
  expect(home.isWell).toBe(false);
  expect(home.money!.margin).toBe(
    (home.money!.got.find(({ currency }) => currency === 'IRR')?.amount ?? 0n) - home.money!.aiCost,
  );
  expect(home.people!.risk).toBeGreaterThanOrEqual(1);
  expect((await as('support', readHome)).money).toBeNull();
  const technical = await as('technical', readHome);
  expect([technical.money, technical.people]).toEqual([null, null]);
  expect(technical.needs.map(({ name }) => name)).not.toContain('trials');
});
