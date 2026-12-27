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
import {
  addSignInRows,
  FIXTURES,
  NOT_FOR_APP,
  ONLY_FOR_PERSON,
  ONLY_WITHOUT_BUSINESS,
  PERSON_ROWS,
  WITHOUT_BUSINESS_ID,
} from '../support/isolation-registry';
import { addPlatformRows } from '../support/platform';

let owner: Client;
let app: Client;
let tables: TenantTable[];
let a: { businessId: string; userId: string };
let b: { businessId: string; userId: string };

beforeAll(async () => {
  owner = await connect('owner');
  app = await connect('app');
  tables = await tenantTables(owner);
  await addPlatformRows(owner);
  const [first, second] = await newBusinesses(owner, 2);
  a = { businessId: first!, userId: await newUser(owner) };
  b = { businessId: second!, userId: await newUser(owner) };
  for (const { businessId, userId } of [a, b]) {
    await owner.query('begin');
    await setTenant(owner, businessId);
    await owner.query(
      `with u as (insert into "User" default values returning "id")
       insert into "Membership" ("id", "businessId", "userId", "role") select $2, $1, "id", 'support' from u`,
      [businessId, userId],
    );
    // Other tables point to the member and come before it in the alphabet.
    const first = [
      'Membership',
      'Branch',
      'Contact',
      'Pipeline',
      'PipelineStage',
      'Deal',
      'ContactImport',
      'RecordKind',
      'ChannelConnection',
      'Conversation',
      'Product',
      'ProductVariant',
      'Warehouse',
      'Order',
      'Store',
      'Till',
      'TillShift',
      'StockTransfer',
      'Parcel',
      'OrderLine',
      'OrderReturn',
      'Cart',
      'Payment',
      'Quote',
      'Invoice',
      'Contract',
      'ProductImport',
      'Automation',
      'ApiKey',
      'WebhookEndpoint',
      'AgentCredit',
      'PlatformInvoice',
    ];
    const isLate = ({ name }: TenantTable) =>
      first.includes(name) ? first.indexOf(name) : first.length;
    for (const { name } of tables.toSorted((x, y) => isLate(x) - isLate(y))) {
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
      if (NOT_FOR_APP.includes(table.name)) continue;
      expect(await rolledBack(app, () => crossingProblems(app, table, a, b))).toEqual([]);
    }
  });

  it('crm_app reaches nothing of the tables that are only for the platform', async () => {
    for (const name of NOT_FOR_APP) {
      await rolledBack(app, async () => {
        await setTenant(app, a.businessId);
        for (const sql of [`select from "${name}"`, `delete from "${name}"`]) {
          expect(await attempt(app, sql), sql).toEqual({ code: '42501' });
        }
        await expect(FIXTURES[name]!(app, a.businessId, a.userId)).rejects.toMatchObject({
          code: '42501',
        });
      });
    }
  });

  // crm_owner has every grant, so here only row-level security and triggers can refuse.
  it('crm_owner cannot cross either, because the security is forced', async () => {
    for (const table of tables) {
      expect(await rolledBack(owner, () => crossingProblems(owner, table, a, b))).toEqual([]);
    }
  });

  it.each(['app', 'owner'] as const)(
    'crm_%s reaches the tables of the sign-in only while no business is set',
    async (role) => {
      const client = role === 'app' ? app : owner;
      await rolledBack(client, async () => {
        await addSignInRows(client, a.userId);
        const refused = { code: '42501' };
        for (const table of ONLY_WITHOUT_BUSINESS.tables) {
          await setTenant(client, '');
          const all = await attempt(client, `select from "${table}"`);
          expect('rows' in all && all.rows, table).toBeGreaterThan(0);
          await setTenant(client, a.businessId);
          expect(await attempt(client, `select from "${table}"`), table).toEqual({ rows: 0 });
          const change = {
            PlatformDataKey: `"wrappedKey" = 'x'`,
            RateCount: '"count" = 0',
            SecurityStep: '"attempts" = 0',
            Session: '"endedAt" = now()',
            SessionToken: '"replacedAt" = now()',
            SignInCode: '"attempts" = 0',
          }[table];
          const update = `update "${table}" set ${change}`;
          expect(await attempt(client, update), table).toEqual({ rows: 0 });
          expect(await attempt(client, `delete from "${table}"`), table).toEqual(
            role === 'app' ? refused : { rows: 0 },
          );
        }
        for (const [table, columns, values] of [
          [
            'SignInCode',
            '"challengeHash", "phone", "codeHash", "expiresAt"',
            `'x', 'x', 'x', now()`,
          ],
          ['RateCount', '"key", "count", "expiresAt"', `'x', 1, now()`],
          ['Session', '"userId", "expiresAt"', `'${a.userId}', now()`],
          ['SessionToken', '"tokenHash", "sessionId"', `'x', '${a.userId}'`],
          ['SecurityStep', '"tokenHash", "purpose", "expiresAt"', `'x', 'passkey_add', now()`],
          ['PlatformDataKey', '"version", "wrappedKey", "masterKeyId"', `1, 'x', 'x'`],
        ]) {
          const add = `insert into "${table}" (${columns}) values (${values})`;
          expect(await attempt(client, add), table).toEqual(refused);
        }
      });
    },
  );

  it.each(['app', 'owner'] as const)(
    'crm_%s reaches what belongs to a person only for that person, and never inside a business',
    async (role) => {
      const client = role === 'app' ? app : owner;
      const be = (userId: string) =>
        client.query("select set_config('app.user_id', $1, true)", [userId]);
      expect(Object.keys(PERSON_ROWS).toSorted()).toEqual(ONLY_FOR_PERSON.tables);
      await rolledBack(client, async () => {
        for (const [table, add] of Object.entries(PERSON_ROWS)) {
          const refused = { code: '42501' };
          const mayAdd = role === 'owner' || table !== 'Alert';
          await setTenant(client, '');
          await be(a.userId);
          // Only raise_alert() adds an alert.
          if (mayAdd) await client.query(add, [a.userId]);
          else {
            expect(await attempt(client, add, [a.userId]), table).toEqual(refused);
            await client.query(`select raise_alert($1, 'test', '{}')`, [a.userId]);
          }
          const sees = async () => attempt(client, `select from "${table}"`);
          /** Refused for a missing right, or no row was found. */
          const cannotTouch = async () => {
            for (const sql of [
              `update "${table}" set "userId" = "userId"`,
              `delete from "${table}"`,
            ]) {
              expect([refused, { rows: 0 }], sql).toContainEqual(await attempt(client, sql));
            }
          };
          expect(await sees(), table).toEqual({ rows: 1 });
          // For somebody else, for the own person too.
          expect(await attempt(client, add, [b.userId]), table).toEqual(refused);

          await be(b.userId);
          expect(await sees(), table).toEqual({ rows: 0 });
          await cannotTouch();
          expect(await attempt(client, add, [a.userId]), table).toEqual(refused);
          await be('');
          expect(await sees(), table).toEqual({ rows: 0 });
          await cannotTouch();
          await be(a.userId);
          await setTenant(client, a.businessId);
          expect(await sees(), table).toEqual({ rows: 0 });
          await cannotTouch();
          expect(await attempt(client, add, [a.userId]), table).toEqual(refused);
        }
      });
    },
  );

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
      'the tables of the sign-in open while a business is set',
      'alter policy no_tenant on "Session" using (true)',
      ['Session: policy no_tenant is not the standard one'],
    ],
    [
      'a person sees what belongs to others',
      'alter policy own_rows on "Passkey" using (true)',
      ['Passkey: policy own_rows is not the standard one'],
    ],
    [
      'the security of the sign-in is removed',
      'alter table "RateCount" no force row level security, disable row level security',
      ['RateCount: row-level security is off', 'RateCount: row-level security is not forced'],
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
      ['Extra: has no fixture', 'Extra: say in SUPPORT whether support may see it'],
    ],
    [
      'a table opens for support without being on the list',
      `select allow_support('"ClosedDay"')`,
      ['ClosedDay: policy support_only is not on the list'],
    ],
    [
      'the platform sees everything of one more table',
      'create policy platform_reads on "ClosedDay" for select to crm_platform using (true)',
      ['ClosedDay: policy platform_reads is not on the list'],
    ],
    [
      'the list of a business is open for everybody',
      'alter policy platform_reads on "Business" to public',
      ['Business: policy platform_reads is not on the list'],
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
        'Extra: say in SUPPORT whether support may see it',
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
