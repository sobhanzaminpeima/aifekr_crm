import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  adminRole,
  attempt,
  connect,
  newBusinesses,
  newUser,
  rolledBack,
  setTenant,
} from '../support/database';

let owner: Client;
let app: Client;
let platform: Client;

beforeAll(async () => {
  [owner, app, platform] = [
    await connect('owner'),
    await connect('app'),
    await connect('platform'),
  ];
});
afterAll(async () => {
  for (const client of [owner, app, platform]) await client?.end();
});

const list = async (sql: string) => (await owner.query(sql)).rows.map((row) => row.item);

it('no sign-in role except the administrator is a superuser or passes row-level security', async () => {
  const strong = await list(
    'select rolname as item from pg_roles where rolcanlogin and (rolsuper or rolbypassrls)',
  );
  expect(strong.filter((role) => role !== adminRole)).toEqual([]);
});

it('the roles have exactly the attributes and memberships they need', async () => {
  const { rows } = await owner.query(`
    select rolname as role, rolcanlogin as login, rolbypassrls as bypass,
           rolsuper or rolcreatedb or rolcreaterole or rolreplication as power
    from pg_roles where rolname ~ '^crm_' order by 1`);
  expect(rows).toEqual([
    { role: 'crm_app', login: true, bypass: false, power: false },
    { role: 'crm_definer', login: false, bypass: true, power: false },
    { role: 'crm_owner', login: true, bypass: false, power: false },
    { role: 'crm_platform', login: true, bypass: false, power: false },
  ]);
  expect(
    await list(`
      select format('%s in %s inherit=%s admin=%s', member::regrole, roleid::regrole,
                    inherit_option, admin_option) as item
      from pg_auth_members where member::regrole::text ~ '^crm_' or roleid::regrole::text ~ '^crm_'`),
  ).toEqual(['crm_owner in crm_definer inherit=f admin=f']);
});

it('crm_owner owns every table, and nobody else can create one', async () => {
  expect(
    await list(`
      select distinct relowner::regrole::text as item from pg_class
      where relnamespace = 'public'::regnamespace`),
  ).toEqual(['crm_owner']);
  expect(
    await list(`
      select rolname as item from pg_roles
      where rolname ~ '^crm_' and has_schema_privilege(rolname, 'public', 'CREATE')`),
  ).toEqual(['crm_owner']);
});

it('crm_definer owns only the listed functions, and they are closed and fixed', async () => {
  const { rows } = await owner.query(`
    select p.proname as name, p.proowner::regrole::text as owner, p.proconfig as config,
           (select array_agg(r.rolname::text order by 1) from pg_roles r
            where r.rolname ~ '^crm_' and has_function_privilege(r.rolname, p.oid, 'EXECUTE')) as may
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and (p.prosecdef or p.proowner = 'crm_definer'::regrole)
    order by 1`);
  const names = [
    'businesses_to_rewrap',
    'claim_outbox_events',
    'dead_outbox_events',
    'delete_expired_idempotency_keys',
    'delete_finished_outbox_events',
    'delete_old_sign_in_rows',
    'sign_in_user',
  ];
  expect(rows).toEqual(
    names.map((name) => ({
      name,
      owner: 'crm_definer',
      config: ['search_path=pg_catalog, pg_temp'],
      may: ['crm_app', 'crm_definer'],
    })),
  );
});

/** All rights on tables and columns, as "Table RIGHT" or "Table.column RIGHT". */
const rightsOf = (role: string) =>
  list(`
    select distinct format('%s %s', c.relname, x.privilege_type) as item
    from pg_class c, aclexplode(c.relacl) x
    where c.relnamespace = 'public'::regnamespace and x.grantee in (0, '${role}'::regrole)
    union
    select format('%s.%s %s', c.relname, a.attname, x.privilege_type)
    from pg_class c join pg_attribute a on a.attrelid = c.oid, aclexplode(a.attacl) x
    where c.relnamespace = 'public'::regnamespace and x.grantee in (0, '${role}'::regrole)
    order by 1`);

it('crm_definer has only the table rights its functions need', async () => {
  expect((await rightsOf('crm_definer')).toSorted()).toEqual([
    'DataKey.businessId SELECT',
    'DataKey.masterKeyId SELECT',
    'IdempotencyKey DELETE',
    'IdempotencyKey.expiresAt SELECT',
    'IdempotencyKey.id SELECT',
    'OutboxEvent DELETE',
    'OutboxEvent SELECT',
    'OutboxEvent.attempts UPDATE',
    'OutboxEvent.nextAttemptAt UPDATE',
    'OutboxEvent.status UPDATE',
    'OutboxEvent.updatedAt UPDATE',
    'RateCount DELETE',
    'RateCount.expiresAt SELECT',
    'RateCount.key SELECT',
    'Session DELETE',
    'Session.endedAt SELECT',
    'Session.expiresAt SELECT',
    'Session.id SELECT',
    'SignInCode DELETE',
    'SignInCode.expiresAt SELECT',
    'SignInCode.id SELECT',
    'User.id SELECT',
    'User.phone INSERT',
    'User.phone SELECT',
    'User.status SELECT',
  ]);
});

it('crm_platform reaches only platform tables', async () => {
  expect((await rightsOf('crm_platform')).toSorted()).toEqual([
    'PlatformAuditLog INSERT',
    'PlatformAuditLog SELECT',
    'PublicHoliday DELETE',
    'PublicHoliday INSERT',
    'PublicHoliday SELECT',
    'PublicHoliday.day UPDATE',
    'PublicHoliday.nameEn UPDATE',
    'PublicHoliday.nameFa UPDATE',
    'PublicHoliday.updatedAt UPDATE',
  ]);
  await rolledBack(platform, async () => {
    for (const table of [
      'Business',
      'User',
      'Membership',
      'AuditLog',
      'OutboxEvent',
      'DataKey',
      'ClosedDay',
      'Branch',
      'MembershipBranch',
      'CustomRole',
      'SignInCode',
      'RateCount',
      'Session',
      'SessionToken',
    ]) {
      expect(await attempt(platform, `select from "${table}"`)).toEqual({ code: '42501' });
    }
    for (const call of [
      'claim_outbox_events(1, 60, null, null)',
      'dead_outbox_events(1)',
      "businesses_to_rewrap('x', null, 1)",
      'delete_finished_outbox_events(1)',
      'delete_expired_idempotency_keys(1)',
      'delete_old_sign_in_rows(1)',
      "sign_in_user('+12025550100')",
    ]) {
      expect(await attempt(platform, `select ${call}`)).toEqual({ code: '42501' });
    }
  });
});

it.each(['AuditLog', 'PlatformAuditLog'])(
  '%s is append-only, also for its owner',
  async (table) => {
    for (const client of [owner, app, platform]) {
      await rolledBack(client, async () => {
        for (const sql of [
          `update "${table}" set "action" = 'x'`,
          `delete from "${table}"`,
          `truncate "${table}"`,
        ]) {
          expect(await attempt(client, sql)).toEqual({ code: '42501' });
        }
      });
    }
  },
);

it('crm_app adds to the platform log but cannot read it', async () => {
  await rolledBack(app, async () => {
    const add = `insert into "PlatformAuditLog"
      ("actorType", "actorId", "action", "targetType", "targetId")
      values ('system', 'test', 'test.create', 'Test', '1')`;
    expect(await attempt(app, add)).toEqual({ rows: 1 });
    expect(await attempt(app, 'select from "PlatformAuditLog"')).toEqual({ code: '42501' });
  });
});

it('the region of a business never changes, also for the owner', async () => {
  const [id] = await newBusinesses(owner, 1);
  await rolledBack(owner, async () => {
    await setTenant(owner, id!);
    const update = (set: string) => attempt(owner, `update "Business" set ${set}`);
    expect(await update(`"region" = 'iran'`)).toEqual({ code: '42501' });
    expect(await update(`"name" = 'New name'`)).toEqual({ rows: 1 });
  });
});

it('crm_app sees a person only through a membership it may see', async () => {
  const [a, b] = await newBusinesses(owner, 2);
  const [first, second] = [await newUser(owner), await newUser(owner)];
  for (const [businessId, userId] of [
    [a, first],
    [b, second],
  ]) {
    await owner.query('begin');
    await setTenant(owner, businessId!);
    await owner.query(
      `insert into "Membership" ("businessId", "userId", "role") values ($1, $2, 'manager')`,
      [businessId, userId],
    );
    await owner.query('commit');
  }
  await rolledBack(app, async () => {
    expect(await attempt(app, 'select from "User"')).toEqual({ rows: 0 });
    await setTenant(app, a!);
    expect((await app.query('select "id" from "User"')).rows).toEqual([{ id: first }]);
  });
});

it('ids are UUIDv7 made by the database', async () => {
  const id = await newUser(owner);
  const { rows } = await owner.query('select uuid_extract_version($1::uuid) as version', [id]);
  expect(rows[0].version).toBe(7);
});
