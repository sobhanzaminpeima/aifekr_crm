import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { openPlatform, type PlatformScope } from '@/lib/db';
import { listBusinesses, readBusiness } from '@/lib/platform/business/look';
import { massPreview, readMass, startMass } from '@/lib/platform/business/mass';
import { listPlans } from '@/lib/platform/product/plans';
import { platformProofOf } from '@/lib/platform/proof';
import { connect, urls } from '../support/database';
import { emptyPlatform, newStaff } from '../support/platform';

// Every list must stay quick with ten thousand customers.
const COUNT = 10_000;
/** What a person does not feel as waiting, with room for a busy computer. */
const QUICK_MS = 400;
const FREE = '01900000-0000-7000-8000-000000000101';
const NAME = 'scale-test-';

const platform = openPlatform(urls.platform, 2);
let owner: Client;
let boss = '';

/** Row-level security also binds the owner of the tables, so each business needs its own context. */
const forEachBusiness = (what: string) =>
  owner.query(`do $$ declare v_id uuid; v_user uuid; i int; begin ${what} end $$`);

beforeAll(async () => {
  owner = await connect('owner');
  await emptyPlatform(owner);
  boss = await newStaff(owner, { role: 'owner' });
  await owner.query('create temp table generated ("id" uuid, "user" uuid)');
  await forEachBusiness(`
    for i in 1..${COUNT} loop
      v_id := uuidv7(); v_user := uuidv7();
      perform set_config('app.tenant_id', v_id::text, true);
      insert into "User" ("id", "name") values (v_user, 'Person ' || i);
      insert into "Business" ("id", "name", "region")
        values (v_id, '${NAME}' || i, case when i % 4 = 0 then 'iran' else 'international' end::"Region");
      insert into "Subscription" ("businessId", "planId", "status") values (v_id, '${FREE}', 'active');
      insert into "Membership" ("businessId", "userId", "role") values (v_id, v_user, 'owner');
      insert into "Branch" ("businessId", "name", "createdByType", "createdById")
        values (v_id, 'Main', 'system', 'test');
      insert into generated values (v_id, v_user);
    end loop;`);
  // A session belongs to no business, so row-level security wants none here.
  await owner.query(`insert into "Session" ("userId", "currentBusinessId", "expiresAt")
    select g."user", g."id", now() + interval '1 day' from generated g, generate_series(1, 2)`);
  for (const table of ['Session', 'Business', 'Subscription', 'Membership', 'Branch', 'User']) {
    await owner.query(`analyze "${table}"`);
  }
}, 120_000);
afterAll(async () => {
  await emptyPlatform(owner);
  // The files after this one share the database.
  await owner.query('delete from "Session" where "userId" in (select "user" from generated)');
  await owner.query('begin');
  await owner.query('alter table "Membership" disable trigger owner_goes');
  await forEachBusiness(`
    for v_id in select "id" from generated loop
      perform set_config('app.tenant_id', v_id::text, true);
      delete from "Membership" where "businessId" = v_id;
      delete from "Branch" where "businessId" = v_id;
      delete from "Subscription" where "businessId" = v_id;
      delete from "Business" where "id" = v_id;
    end loop;
    delete from "User" where "id" in (select "user" from generated);`);
  await owner.query('alter table "Membership" enable trigger owner_goes');
  await owner.query('commit');
  await platform.close();
  await owner.end();
}, 120_000);

const as = <T>(fn: (scope: PlatformScope) => Promise<T>) =>
  platform.withPlatform({ type: 'support', id: boss }, fn);
/** The best of three, so that another program on this computer does not decide. */
async function timed<T>(fn: (scope: PlatformScope) => Promise<T>) {
  let best = Infinity;
  let result!: T;
  for (let i = 0; i < 3; i++) {
    const start = performance.now();
    result = await as(fn);
    best = Math.min(best, performance.now() - start);
  }
  return { result, ms: Math.round(best) };
}

it('the list, a search, a filter, one business and the plans are quick', async () => {
  const first = await timed((scope) => listBusinesses(scope, {}));
  expect(first.result.rows).toHaveLength(50);
  const last = first.result.rows.at(-1)!.id;
  const times = {
    first: first.ms,
    next: (await timed((scope) => listBusinesses(scope, { before: last }))).ms,
    filter: (await timed((scope) => listBusinesses(scope, { status: 'active', planId: FREE }))).ms,
    rareName: (await timed((scope) => listBusinesses(scope, { search: `${NAME}77` }))).ms,
    nobody: (await timed((scope) => listBusinesses(scope, { search: 'zzzz' }))).ms,
    person: (await timed((scope) => listBusinesses(scope, { search: 'Person 4321' }))).ms,
    phone: (await timed((scope) => listBusinesses(scope, { search: '+12025550199' }))).ms,
    one: (await timed((scope) => readBusiness(scope, last))).ms,
    plans: (await timed(listPlans)).ms,
    preview: (await timed((scope) => massPreview(scope, { region: 'iran', planId: FREE }))).ms,
  };
  for (const [name, ms] of Object.entries(times)) expect(ms, name).toBeLessThan(QUICK_MS);
}, 60_000);

it('a work on all of them is saved in seconds, and each page of it is quick', async () => {
  const total = (await as((scope) => massPreview(scope, {}))).total;
  expect(total).toBeGreaterThanOrEqual(COUNT);
  const begin = performance.now();
  const id = await as((scope) =>
    startMass(
      scope,
      {
        filter: {},
        change: { kind: 'business.limits', name: 'users', value: 5 },
        reason: 'آزمایش',
        typed: String(total),
      },
      platformProofOf({
        sessionId: 's',
        staffId: boss,
        name: 'x',
        role: 'owner',
        isEmergency: false,
        provedNow: true,
      }),
    ),
  );
  const ms = Math.round(performance.now() - begin);
  const page = await timed((scope) => readMass(scope, { id, after: '9000' }));
  expect(page.result.items).toHaveLength(50);
  expect(ms).toBeLessThan(5000);
  expect(page.ms).toBeLessThan(QUICK_MS);
}, 60_000);

it('what the pages read goes along an index, never through whole tables', async () => {
  await owner.query('begin');
  try {
    // The function belongs to this role, which alone may read everything it reads.
    const { rows } = await owner.query(
      `select "prosrc" from pg_proc where "proname" = 'platform_businesses'`,
    );
    const body: string = rows[0].prosrc
      .replaceAll('p_search', 'null::text')
      .replaceAll('p_status', 'null::"BusinessStatus"')
      .replaceAll(/p_plan\b/g, 'null::uuid')
      .replaceAll('p_before', 'null::uuid')
      .replaceAll('p_region', 'null::"Region"')
      .replaceAll('p_subscription', 'null::"SubscriptionStatus"')
      .replaceAll('p_limit', '51');
    await owner.query('set local role crm_definer');
    const plan = (await owner.query(`explain (analyze, buffers) ${body}`)).rows
      .map((row) => row['QUERY PLAN'])
      .join('\n');
    expect(plan).toMatch(/Index Scan Backward using "Business_pkey"/);
    expect(plan).not.toMatch(/Seq Scan on "(Business|Membership|Branch|Session|User)"/);
  } finally {
    await owner.query('rollback');
  }
});
