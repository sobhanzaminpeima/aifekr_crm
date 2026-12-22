import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  attempt,
  connect,
  newBusinesses,
  newUser,
  rolledBack,
  setTenant,
} from '../support/database';
import {
  catalogProblems,
  crossingProblems,
  tenantTables,
  type TenantTable,
} from '../support/isolation';
import { FIXTURES, WITHOUT_BUSINESS_ID } from '../support/isolation-registry';

let owner: Client;
let app: Client;
let tables: TenantTable[];
let a: { businessId: string; userId: string };
let b: { businessId: string; userId: string };

beforeAll(async () => {
  owner = await connect('owner');
  app = await connect('app');
  tables = await tenantTables(owner);
  const [first, second] = await newBusinesses(owner, 2);
  a = { businessId: first!, userId: await newUser(owner) };
  b = { businessId: second!, userId: await newUser(owner) };
  for (const { businessId, userId } of [a, b]) {
    await owner.query('begin');
    await setTenant(owner, businessId);
    for (const { name } of tables) {
      if (name !== 'Business') await FIXTURES[name]?.(owner, businessId, userId);
    }
    await owner.query('commit');
  }
});

afterAll(async () => {
  await app?.end();
  await owner?.end();
});

describe('tenant isolation', () => {
  it('every table is protected, or listed with a reason', async () => {
    expect(await catalogProblems(owner)).toEqual([]);
  });

  it('the lists name only tables that exist', async () => {
    const { rows } = await owner.query(
      `select relname as name from pg_class
       where relkind = 'r' and relnamespace = 'public'::regnamespace`,
    );
    const names = rows.map((row) => row.name);
    expect(names).toEqual(expect.arrayContaining(Object.keys(WITHOUT_BUSINESS_ID)));
    expect(tables.map((table) => table.name).toSorted()).toEqual(Object.keys(FIXTURES).toSorted());
  });

  it('crm_app cannot cross from one business to another in any table', async () => {
    for (const table of tables) {
      expect(await rolledBack(app, () => crossingProblems(app, table, a, b))).toEqual([]);
    }
  });

  // crm_owner has every grant, so here only row-level security and triggers can refuse.
  it('crm_owner cannot cross either, because the security is forced', async () => {
    for (const table of tables) {
      expect(await rolledBack(owner, () => crossingProblems(owner, table, a, b))).toEqual([]);
    }
  });

  it('a setting that is not a uuid gives an error, not rows', async () => {
    await rolledBack(app, async () => {
      await setTenant(app, "' or true --");
      expect(await attempt(app, 'select from "Membership"')).toEqual({ code: '22P02' });
    });
  });
});

describe('the check finds a weakness', () => {
  /** Applies a change as crm_owner, looks, and takes it back. */
  const after = (sql: string, look = () => catalogProblems(owner)) =>
    rolledBack(owner, async () => {
      await owner.query(sql);
      return look();
    });
  const outbox = { name: 'OutboxEvent', column: 'businessId' };
  const cross = () => crossingProblems(owner, outbox, a, b);

  const TENANT = `"businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid`;
  const newTable = (columns: string, name = 'Extra') => `
    create table "${name}" ("id" uuid primary key default uuidv7(), ${columns});
    alter table "${name}" enable row level security;
    alter table "${name}" force row level security;`;

  it.each([
    [
      'row-level security is removed',
      'alter table "OutboxEvent" disable row level security',
      ['OutboxEvent: row-level security is off'],
    ],
    [
      'FORCE is removed',
      'alter table "OutboxEvent" no force row level security',
      ['OutboxEvent: row-level security is not forced'],
    ],
    [
      'an open policy is added',
      'create policy open on "OutboxEvent" using (true)',
      ['OutboxEvent: policy open is not on the list'],
    ],
    [
      'the tenant policy is loosened',
      'alter policy tenant_isolation on "OutboxEvent" using (true)',
      ['OutboxEvent: policy tenant_isolation is not the standard one'],
    ],
    [
      'only the check of new rows is loosened',
      'alter policy tenant_isolation on "OutboxEvent" with check (true)',
      ['OutboxEvent: policy tenant_isolation is not the standard one'],
    ],
    [
      'the tenant policy is dropped',
      'drop policy tenant_isolation on "OutboxEvent"',
      ['OutboxEvent: has no policy tenant_isolation'],
    ],
    [
      'a listed exception is widened',
      'alter policy own_memberships on "Membership" using (true)',
      ['Membership: policy own_memberships is not on the list'],
    ],
    [
      'businessId may be null',
      'alter table "OutboxEvent" alter "businessId" drop not null',
      ['OutboxEvent: businessId may be null'],
    ],
    [
      'the policy of the tenant itself is loosened',
      'alter policy tenant_isolation on "Business" using (true)',
      ['Business: policy tenant_isolation is not the standard one'],
    ],
    [
      'a new table without businessId is not listed',
      newTable('"note" text'),
      ['Extra: has no businessId and is not on the list'],
    ],
    [
      'a new tenant table has no fixture',
      newTable('"businessId" uuid not null, unique ("businessId", "id")') +
        `create policy tenant_isolation on "Extra" using (${TENANT}) with check (${TENANT})`,
      ['Extra: has no fixture'],
    ],
    [
      'a new tenant table has no security at all',
      'create table "Extra" ("id" uuid primary key, "businessId" text)',
      [
        'Extra: row-level security is off',
        'Extra: row-level security is not forced',
        'Extra: has no fixture',
        'Extra: businessId may be null',
        'Extra: businessId is not a uuid',
        'Extra: has no policy tenant_isolation',
        'Extra: no index starts with businessId',
      ],
    ],
    [
      'a foreign key leaves out businessId',
      'alter table "IdempotencyKey" add "eventId" uuid references "OutboxEvent" ("id")',
      ['IdempotencyKey: foreign key IdempotencyKey_eventId_fkey does not contain businessId'],
    ],
    [
      'an index does not start with businessId',
      'create index "Extra_idx" on "OutboxEvent" ("topic")',
      ['OutboxEvent: index Extra_idx does not start with businessId'],
    ],
    [
      'a view is added',
      'create view "AllEvents" as select * from "OutboxEvent"',
      [
        'AllEvents: views need a rule in this test first',
        'AllEvents: has no businessId and is not on the list',
      ],
    ],
  ])('%s', async (_name, sql, problems) => {
    expect(await after(sql)).toEqual(problems);
  });

  it.each([
    ['row-level security is removed', 'alter table "OutboxEvent" disable row level security'],
    ['FORCE is removed', 'alter table "OutboxEvent" no force row level security'],
    ['an open policy is added', 'create policy open on "OutboxEvent" using (true)'],
  ])('and rows really cross when %s', async (_name, sql) => {
    const found = (await after(sql, cross)).join('\n');
    for (const part of [
      'SELECT without a context',
      'INSERT without a context',
      'A reads B',
      'A changes B',
      'A deletes B',
      'A moves a row to B',
      'A inserts for B',
    ]) {
      expect(found).toContain(`OutboxEvent: ${part}`);
    }
  });

  it('a table without a fixture is a problem, not a skip', async () => {
    const table = { name: 'Extra', column: 'businessId' };
    expect(await crossingProblems(app, table, a, b)).toEqual(['Extra: has no fixture']);
  });
});
