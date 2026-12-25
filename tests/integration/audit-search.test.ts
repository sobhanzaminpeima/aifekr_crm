import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { writeAudit } from '@/lib/audit';
import {
  AUDIT_PAGE,
  businessLogQuery,
  peopleInAudit,
  searchAudit,
  type AuditFilter,
} from '@/lib/audit/search';
import { createBusiness } from '@/lib/business/create';
import type { TenantScope } from '@/lib/db';
import { AREAS } from '@/lib/support/describe';
import { connect, newUser, testDatabase } from '../support/database';
import { newMember } from '../support/members';

const db = testDatabase(3);
let owner: Client;
let place: { businessId: string; boss: string };

async function newPlace() {
  const boss = await newUser(owner);
  const { businessId } = await createBusiness(db, {
    userId: boss,
    name: 'دفتر',
    region: 'international',
    industry: 'clinic',
    branch: 'یک',
  });
  return { businessId, boss };
}
const as = <T>(userId: string, fn: (scope: TenantScope) => Promise<T>, id = place.businessId) =>
  db.withTenant({ businessId: id, actor: { type: 'user', id: userId } }, fn);
const search = (filter?: AuditFilter) => as(place.boss, (scope) => searchAudit(scope, filter));

const ROWS = 200_000;
const KINDS = ['branch.update', 'member.change_place', 'business.update', 'data_key.rewrap'];
const DAY = 24 * 60 * 60 * 1000;
const START = Date.parse('2025-01-01T00:00:00Z');

beforeAll(async () => {
  owner = await connect('owner');
  place = await newPlace();
  // Ten rows share each instant, so that the pages must also go by the id.
  await owner.query('begin');
  await owner.query("select set_config('app.tenant_id', $1, true)", [place.businessId]);
  await owner.query(
    `insert into "AuditLog" ("businessId", "actorType", "actorId", "action", "targetType",
       "targetId", "after", "createdAt")
     select $1, (case when n % 1000 = 0 then 'system' else 'user' end)::"ActorType",
       case when n % 1000 = 0 then 'worker' else $2 end, ($3::text[])[n % 4 + 1], 'Test', n::text,
       jsonb_build_object('name', n::text), $4::timestamptz + (n / 10) * interval '1 minute'
     from generate_series(1, $5) as n`,
    [place.businessId, place.boss, KINDS, new Date(START).toISOString(), ROWS],
  );
  await owner.query('commit');
  await owner.query('analyze "AuditLog"');
}, 90_000);

afterAll(async () => {
  // The log refuses to be emptied, also by its owner. Later tests should not carry these rows.
  await owner.query('begin');
  await owner.query("select set_config('app.tenant_id', $1, true)", [place.businessId]);
  await owner.query('alter table "AuditLog" disable trigger append_only');
  await owner.query(`delete from "AuditLog" where "targetType" = 'Test'`);
  await owner.query('alter table "AuditLog" enable trigger append_only');
  await owner.query('commit');
  await db.close();
  await owner.end();
}, 60_000);

describe('the log of a business', () => {
  it('goes through all pages without a gap or a double, and back', async () => {
    const until = new Date(START + 60 * 60 * 1000);
    const seen: string[] = [];
    let older: string | undefined;
    let last;
    do {
      last = await search({ until, older });
      expect(last.rows.length).toBeLessThanOrEqual(AUDIT_PAGE);
      seen.push(...last.rows.map(({ targetId }) => targetId));
      older = last.older;
    } while (older);
    // Every row before the end of the first hour: 0 to 59 minutes, ten each, but there is no row 0.
    expect(new Set(seen).size).toBe(599);
    expect(seen).toHaveLength(599);
    const back = await search({ until, newer: last.newer });
    expect(back.rows.map(({ targetId }) => targetId)).toEqual(
      seen.slice(599 - last.rows.length - AUDIT_PAGE, 599 - last.rows.length),
    );
  });

  it('filters by person, by kind and by time together', async () => {
    const [from, until] = [new Date(START + 10 * DAY), new Date(START + 11 * DAY)];
    const { rows } = await search({ who: `user:${place.boss}`, areas: AREAS.staff, from, until });
    expect(rows).toHaveLength(AUDIT_PAGE);
    for (const row of rows) {
      expect(row).toMatchObject({ actorId: place.boss, action: 'member.change_place' });
      expect(+row.createdAt).toBeGreaterThanOrEqual(+from);
      expect(+row.createdAt).toBeLessThan(+until);
    }
    const system = await search({ who: 'system', until });
    expect(new Set(system.rows.map(({ actorType }) => actorType))).toEqual(new Set(['system']));
    expect((await search({ who: 'agent' })).rows).toEqual([]);
    expect((await search({ areas: [] })).rows).toEqual([]);
  });

  it('is not moved by strange values from the address', async () => {
    const plain = await search({ until: new Date(START + DAY) });
    for (const strange of ["'; drop table x", 'user:1', '1_2', '٣']) {
      const same = await search({
        until: new Date(START + DAY),
        who: strange,
        older: strange,
        newer: strange,
      });
      expect(same.rows).toEqual(plain.rows);
    }
  });

  it('gives names for ids, hides secrets, and offers the people of this business', async () => {
    const seller = await newMember(owner, place.businessId, { role: 'seller' });
    await owner.query('update "User" set "name" = $2 where "id" = $1', [seller, 'نگار']);
    // A short hex string can also occur in the timestamp of every UUIDv7 in this row.
    const secret = 'audit-only-marker';
    await as(place.boss, (scope) =>
      writeAudit(scope, {
        action: 'member.close_access',
        targetType: 'Membership',
        targetId: seller,
        after: { recordsTo: seller, token: secret },
      }),
    );
    const { rows, names } = await search();
    expect(names.get(seller)).toBe('نگار');
    expect(rows[0]?.after).toEqual({ recordsTo: seller, token: '[redacted]' });
    expect(JSON.stringify(rows[0])).not.toContain(secret);
    const people = await as(place.boss, peopleInAudit);
    expect(people.map(({ userId }) => userId).sort()).toEqual([place.boss, seller].sort());
  });

  it('is only for those who may read it, and only of the own business', async () => {
    const other = await newPlace();
    for (const role of ['seller', 'branch_manager', 'cashier'] as const) {
      const userId = await newMember(owner, place.businessId, { role });
      await expect(as(userId, (scope) => searchAudit(scope))).rejects.toThrow('access.denied');
      await expect(as(userId, peopleInAudit)).rejects.toThrow('access.denied');
    }
    await expect(as(other.boss, (scope) => searchAudit(scope))).rejects.toThrow('access.denied');
    const own = await as(other.boss, (scope) => searchAudit(scope), other.businessId);
    expect(own.rows.length).toBeLessThan(10);
    const manager = await newMember(owner, place.businessId, { role: 'manager' });
    expect((await as(manager, (scope) => searchAudit(scope))).rows).toHaveLength(AUDIT_PAGE);
  });
});

describe('with 200,000 rows', () => {
  type Plan = { 'Node Type': string; 'Index Name'?: string; Plans?: Plan[] };
  const nodesOf = (plan: Plan): Plan[] => [plan, ...(plan.Plans ?? []).flatMap(nodesOf)];
  const middle = `${START + 7 * DAY}_00000000-0000-0000-0000-000000000000`;

  /** What the application itself would wait for, with its own rights. */
  async function explain(filter: AuditFilter) {
    const { text, values } = businessLogQuery(place.businessId, filter);
    const app = await connect('app');
    try {
      await app.query('begin');
      await app.query("select set_config('app.tenant_id', $1, true)", [place.businessId]);
      const { rows } = await app.query(`explain (analyze, format json) ${text}`, values);
      const result = rows[0]['QUERY PLAN'][0];
      const nodes = nodesOf(result.Plan);
      return {
        milliseconds: result['Execution Time'] as number,
        steps: nodes.map((node) => node['Index Name'] ?? node['Node Type']),
      };
    } finally {
      await app.query('rollback');
      await app.end();
    }
  }

  it.each<[string, () => AuditFilter]>([
    ['the first page', () => ({})],
    ['a late page', () => ({ older: middle })],
    ['backwards', () => ({ newer: middle })],
    ['one person', () => ({ who: `user:${place.boss}` })],
    ['one kind', () => ({ areas: AREAS.staff })],
    ['a period', () => ({ from: new Date(START + DAY), until: new Date(START + 2 * DAY) })],
  ])('reads %s from the index, without a sort of everything', async (_, filter) => {
    const { steps, milliseconds } = await explain(filter());
    expect(steps).toContain('AuditLog_businessId_createdAt_idx');
    expect(steps).not.toContain('Seq Scan');
    expect(steps).not.toContain('Sort');
    expect(milliseconds).toBeLessThan(200);
  });

  it('answers soon enough also when it must look at every row and finds none', async () => {
    const { milliseconds } = await explain({ who: 'agent' });
    console.log(`nothing found: ${milliseconds} ms`);
    expect(milliseconds).toBeLessThan(2000);
  });
});
