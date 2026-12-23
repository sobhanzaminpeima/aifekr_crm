import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { openPlatform, type Actor, type TenantScope } from '@/lib/db';
import { addClosedDay, listHolidays, removeClosedDay } from '@/lib/holidays';
import {
  addPublicHoliday,
  addSolarHolidays,
  changePublicHoliday,
  removePublicHoliday,
} from '@/lib/holidays/platform';
import {
  actor,
  attempt,
  connect,
  newBusinesses,
  rolledBack,
  setTenant,
  testDatabase,
  urls,
} from '../support/database';

const YEAR = { from: '2026-03-21', to: '2027-03-20' } as const; // 1405
const db = testDatabase(2);
const platform = openPlatform(urls.platform);
let owner: Client;
let app: Client;
let iranian: string;
let foreign: string;

beforeAll(async () => {
  [owner, app] = [await connect('owner'), await connect('app')];
  [foreign] = (await newBusinesses(owner, 1)) as [string];
  iranian = await db.newId();
  await owner.query('begin');
  await setTenant(owner, iranian);
  await owner.query(`insert into "Business" ("id", "name", "region") values ($1, 'x', 'iran')`, [
    iranian,
  ]);
  await owner.query('commit');
  await platform.withPlatform(actor, (scope) => addSolarHolidays(scope, 1405));
});
afterAll(async () => {
  await owner.query('delete from "PublicHoliday"');
  for (const client of [owner, app]) await client.end();
  await platform.close();
  await db.close();
});

const inside = <T>(businessId: string, fn: (scope: TenantScope) => Promise<T>) =>
  db.withTenant({ businessId, actor }, fn);
const auditOf = async (targetType: string) =>
  (
    await owner.query(
      `select "action", "before", "after" from "PlatformAuditLog"
       where "targetType" = $1 order by "id"`,
      [targetType],
    )
  ).rows;

it('an Iranian business has the official holidays, in the language of the reader', async () => {
  const fa = await inside(iranian, (scope) => listHolidays(scope, YEAR, 'fa'));
  expect(fa).toHaveLength(10);
  expect(fa[0]).toEqual({ day: '2026-03-21', name: 'آغاز نوروز', source: 'public' });
  expect(fa.at(-1)).toEqual({
    day: '2027-03-20',
    name: 'روز ملی شدن صنعت نفت ایران',
    source: 'public',
  });
  const one = { from: '2027-02-11', to: '2027-02-11' } as const;
  const en = await inside(iranian, (scope) => listHolidays(scope, one, 'en'));
  expect(en.map((holiday) => holiday.name)).toEqual(['Victory of the Islamic Revolution']);
  expect(await inside(foreign, (scope) => listHolidays(scope, YEAR, 'fa'))).toEqual([]);
});

it('a business adds, renames, takes back and adds again its own closed day', async () => {
  const day = '2026-12-24';
  const range = { from: day, to: day } as const;
  const own = (businessId = iranian) =>
    inside(businessId, (scope) => listHolidays(scope, range, 'fa'));

  await inside(iranian, (scope) => addClosedDay(scope, { day, name: ' انبارگرداني ' }));
  expect(await own()).toEqual([{ day, name: 'انبارگردانی', source: 'own' }]);
  expect(await own(foreign)).toEqual([]);

  // The same again changes nothing and writes no audit entry.
  await inside(iranian, (scope) => addClosedDay(scope, { day, name: 'انبارگردانی' }));
  await inside(iranian, (scope) => addClosedDay(scope, { day, name: 'تعمیرات' }));
  await inside(iranian, (scope) => removeClosedDay(scope, day));
  expect(await own()).toEqual([]);
  await expect(inside(iranian, (scope) => removeClosedDay(scope, day))).rejects.toMatchObject({
    code: 'holidays.not_found',
  });
  await inside(iranian, (scope) => addClosedDay(scope, { day, name: 'سفر' }));
  expect(await own()).toEqual([{ day, name: 'سفر', source: 'own' }]);

  const log = await inside(iranian, ({ tx }) =>
    tx.auditLog.findMany({ where: { targetType: 'ClosedDay' }, orderBy: { id: 'asc' } }),
  );
  expect(log.map((entry) => entry.action)).toEqual([
    'closed_day.add',
    'closed_day.add',
    'closed_day.remove',
    'closed_day.add',
  ]);
  expect(log[1]).toMatchObject({
    before: { day, name: 'انبارگردانی' },
    after: { day, name: 'تعمیرات' },
  });
});

it('refuses a day that does not exist and an empty name', async () => {
  const add = (day: string, name: string) =>
    inside(iranian, (scope) => addClosedDay(scope, { day: day as '2026-01-01', name }));
  await expect(add('2026-02-30', 'x')).rejects.toThrow('must be a day');
  await expect(add('2026-2-3', 'x')).rejects.toThrow('must be a day');
  await expect(add('2026-02-03', '  ')).rejects.toThrow();
});

it('the platform adds, moves and removes an official holiday, with an audit entry', async () => {
  const admin: Actor = { type: 'user', id: 'super-admin' };
  const eid = { day: '2031-01-05', nameFa: 'نمونه', nameEn: 'Sample' } as const;
  const run = platform.withPlatform;
  expect(await run(admin, (scope) => addPublicHoliday(scope, 'IR', eid))).toBe(true);
  expect(await run(admin, (scope) => addPublicHoliday(scope, 'IR', eid))).toBe(false);
  const { rows } = await owner.query(`select "id"::text from "PublicHoliday" where "nameEn" = $1`, [
    eid.nameEn,
  ]);
  const id = rows[0].id as string;
  const moved = { ...eid, day: '2031-01-06' } as const;
  await run(admin, (scope) => changePublicHoliday(scope, id, moved));
  await run(admin, (scope) => removePublicHoliday(scope, id));
  await expect(run(admin, (scope) => removePublicHoliday(scope, id))).rejects.toMatchObject({
    code: 'holidays.not_found',
  });
  const before = { country: 'IR', ...eid };
  const after = { country: 'IR', ...moved };
  expect((await auditOf('PublicHoliday')).slice(-3)).toEqual([
    { action: 'public_holiday.add', before: null, after: before },
    { action: 'public_holiday.change', before, after },
    { action: 'public_holiday.remove', before: after, after: null },
  ]);
  // Repeating the seed adds nothing.
  expect(await run(admin, (scope) => addSolarHolidays(scope, 1405))).toBe(0);
});

it('the application can read the official holidays, but not change them', async () => {
  await rolledBack(app, async () => {
    expect(await attempt(app, 'select from "PublicHoliday"')).toEqual({ rows: 10 });
    for (const sql of [
      `insert into "PublicHoliday" ("country", "day", "nameFa", "nameEn") values ('IR', now(), 'x', 'x')`,
      `update "PublicHoliday" set "nameFa" = 'x'`,
      'delete from "PublicHoliday"',
    ]) {
      expect(await attempt(app, sql)).toEqual({ code: '42501' });
    }
    // Its own closed days are never deleted, only marked.
    await setTenant(app, iranian);
    expect(await attempt(app, 'delete from "ClosedDay"')).toEqual({ code: '42501' });
  });
});
