import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { accessOf } from '@/lib/access';
import { createBusiness } from '@/lib/business/create';
import { MAX_OWN } from '@/lib/business/own';
import { writeAudit, writeBusinessAudit } from '@/lib/audit';
import { openPlatform, type PlatformScope } from '@/lib/db';
import {
  attempt,
  connect,
  newUser,
  rolledBack,
  setTenant,
  testDatabase,
  urls,
} from '../support/database';
import { inBusiness, newMember } from '../support/members';
import { actAsStaff, emptyPlatform, newStaff, newStaffSession } from '../support/platform';
import { newPhone, signInTools, startAt } from '../support/sign-in';

// A table as later stages make it, with content of a customer, and with the one line for support. A
// second one without the line. Only the test database has them, and only while this file runs.
const OPENED = 'TestContact';
const CLOSED = 'TestSecret';

const platform = openPlatform(urls.platform, 4);
const db = testDatabase(4);
const app = signInTools(db);
let owner: Client;
let raw: Client;
const dropTables = () => owner.query(`drop table if exists "${OPENED}", "${CLOSED}"`);

beforeAll(async () => {
  owner = await connect('owner');
  raw = await connect('platform');
  startAt(1100);
  await dropTables();
  for (const table of [OPENED, CLOSED]) {
    await owner.query(`
      create table "${table}" ("id" uuid primary key default uuidv7(),
        "businessId" uuid not null references "Business" ("id"), "name" text not null);
      alter table "${table}" enable row level security;
      alter table "${table}" force row level security;
      create policy tenant_isolation on "${table}"
        using ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)
        with check ("businessId" = nullif(current_setting('app.tenant_id', true), '')::uuid)`);
  }
  await owner.query(`select allow_support('"${OPENED}"')`);
  await owner.query(`grant insert, update ("name") on "${OPENED}" to crm_platform`);
});
beforeEach(() => emptyPlatform(owner));
afterAll(async () => {
  await emptyPlatform(owner);
  await dropTables();
  for (const one of [platform, db]) await one.close();
  for (const client of [owner, raw]) await client.end();
});

const as = <T>(staffId: string, fn: (scope: PlatformScope) => Promise<T>) =>
  platform.withPlatform({ type: 'support', id: staffId }, fn);

async function newPlace(name = 'کافه') {
  const userId = await newUser(owner);
  const { businessId } = await createBusiness(db, {
    userId,
    name,
    region: 'international',
    industry: 'clinic',
    branch: 'یک',
  });
  await inBusiness(owner, businessId, async () => {
    for (const table of [OPENED, CLOSED]) {
      await owner.query(`insert into "${table}" ("businessId", "name") values ($1, 'سارا')`, [
        businessId,
      ]);
    }
  });
  return { businessId, boss: userId };
}
const inPlace = <T>(
  { businessId, boss }: { businessId: string; boss: string },
  fn: Parameters<typeof db.withTenant<T>>[1],
) => db.withTenant({ businessId, actor: { type: 'user', id: boss } }, fn);

/** A helper with a session, who asked, and an owner who said yes. */
async function opened(
  place: Awaited<ReturnType<typeof newPlace>>,
  scope: 'read' | 'write' = 'read',
) {
  const staffId = await newStaff(owner);
  const sessionId = await newStaffSession(owner, staffId);
  const { businessId, boss } = place;
  const accessId = (await as(staffId, ({ requestSupport }) =>
    requestSupport({ businessId, scope, hours: 2, reason: 'سفارش ثبت نمی‌شود' }),
  ))!;
  await inPlace(place, ({ tx }) =>
    tx.supportAccess.update({
      where: { id: accessId },
      data: { status: 'open', decidedById: boss },
    }),
  );
  return { staffId, sessionId, accessId };
}
type Visitor = Awaited<ReturnType<typeof opened>>;
const NAMES = `select "businessId"::text, "name" from "${OPENED}"`;
type Row = { businessId: string; name: string };
/** The names that a visit shows. null: the database did not let the visitor in. */
const look = (visitor: Visitor) =>
  platform.withSupport(
    { ...visitor, what: 'test.list' },
    ({ scope }) => scope.tx.$queryRaw<Row[]>`select "businessId"::text, "name" from "TestContact"`,
  );
const alertsOf = (userId: string) =>
  rolledBack(owner, async () => {
    await owner.query("select set_config('app.user_id', $1, true)", [userId]);
    const { rows } = await owner.query('select "kind", "data" from "Alert" order by "id"');
    return rows;
  });

describe('support access', () => {
  it('shows exactly this business to exactly this person, and writes it into its log', async () => {
    const [place, other] = [await newPlace(), await newPlace('دیگری')];
    const visitor = await opened(place);
    expect(await look(visitor)).toEqual([{ businessId: place.businessId, name: 'سارا' }]);
    const log = await inPlace(place, ({ tx }) => tx.supportLog.findMany());
    expect(log).toMatchObject([{ staffId: visitor.staffId, what: 'test.list', staffName: 'Test' }]);
    expect(await inPlace(other, ({ tx }) => tx.supportLog.findMany())).toEqual([]);
    expect((await alertsOf(place.boss)).at(-1)).toEqual({
      kind: 'support_requested',
      data: { person: 'Test', business: 'کافه' },
    });

    const told = async () =>
      (await owner.query('select "staffId"::text, "data" from "PlatformAlert"')).rows;
    expect(await told()).toEqual([{ staffId: visitor.staffId, data: { business: 'کافه' } }]);
    const colleague = await newStaff(owner);
    const session = await newStaffSession(owner, colleague);
    expect(await look({ ...visitor, staffId: colleague, sessionId: session })).toBeNull();
    // With the session of somebody else.
    expect(await look({ ...visitor, sessionId: session })).toBeNull();
    for (const accessId of ['x', visitor.sessionId]) {
      expect(await look({ ...visitor, accessId })).toBeNull();
    }
  });

  it('is opened by the database: without the visit, or with another business, nothing shows', async () => {
    const [place, other] = [await newPlace(), await newPlace()];
    const { staffId, sessionId, accessId } = await opened(place);
    const count = async (table = OPENED) => attempt(raw, `select from "${table}"`);
    const enter = () =>
      raw.query('select enter_support($1, $2, $3)', [accessId, sessionId, 'test.list']);
    await rolledBack(raw, async () => {
      await actAsStaff(raw, staffId);
      await setTenant(raw, place.businessId);
      expect(await count()).toEqual({ rows: 0 });
      await enter();
      expect(await count()).toEqual({ rows: 1 });
      // A table without the line stays closed.
      expect(await count(CLOSED)).toEqual({ code: '42501' });
      await setTenant(raw, other.businessId);
      expect(await count()).toEqual({ rows: 0 });
      await setTenant(raw, '');
      expect(await count()).toEqual({ rows: 0 });
    });
    // The visit counted for that transaction only.
    await raw.query('begin');
    await actAsStaff(raw, staffId);
    await enter();
    await raw.query('commit');
    await rolledBack(raw, async () => {
      await actAsStaff(raw, staffId);
      await setTenant(raw, place.businessId);
      expect(await count()).toEqual({ rows: 0 });
      // Nobody writes the line of the log by hand.
      expect(await attempt(raw, `insert into "SupportLog" default values`)).toEqual({
        code: '42501',
      });
    });
  });

  it.each([
    ['the time is over', 'time'],
    ['the owner ended it', 'owner'],
    ['the platform ended it', 'platform'],
    ['the account of the helper is closed', 'staff'],
    ['the session of the helper has ended', 'session'],
  ])('is over at once when %s', async (_, how) => {
    const place = await newPlace();
    const visitor = await opened(place);
    expect(await look(visitor)).toHaveLength(1);
    const { accessId, staffId, sessionId } = visitor;
    if (how === 'time') {
      await inBusiness(owner, place.businessId, async () => {
        await owner.query('alter table "SupportAccess" disable trigger support_access_rules');
        await owner.query(`update "SupportAccess" set "endsAt" = now() where "id" = $1`, [
          accessId,
        ]);
        await owner.query('alter table "SupportAccess" enable trigger support_access_rules');
      });
    } else if (how === 'owner') {
      await inPlace(place, ({ tx }) =>
        tx.supportAccess.update({
          where: { id: accessId },
          data: { status: 'ended', endedByType: 'user', endedById: place.boss },
        }),
      );
    } else if (how === 'platform') {
      expect(await as(staffId, ({ endSupport }) => endSupport(accessId))).toBe(true);
      expect(await as(staffId, ({ endSupport }) => endSupport(accessId))).toBe(false);
    } else if (how === 'staff') {
      const { rows } = await owner.query(`select "id" from "PlatformStaff" where "role" = 'owner'`);
      await as(rows[0].id, ({ tx }) =>
        tx.platformStaff.update({
          where: { id: staffId },
          data: { status: 'disabled', disabledAt: new Date() },
        }),
      );
    } else {
      await owner.query('update "PlatformSession" set "endedAt" = now() where "id" = $1', [
        sessionId,
      ]);
    }
    expect(await look(visitor)).toBeNull();
  });

  it('refuses an idle session both during a visit and at the next entry', async () => {
    const place = await newPlace();
    const visitor = await opened(place);
    const { staffId, sessionId, accessId } = visitor;
    await rolledBack(raw, async () => {
      await actAsStaff(raw, staffId);
      await raw.query('select enter_support($1, $2, $3)', [accessId, sessionId, 'x']);
      await setTenant(raw, place.businessId);
      expect(await attempt(raw, NAMES)).toEqual({ rows: 1 });
      await owner.query(
        `update "PlatformSession" set "lastSeenAt" = clock_timestamp() - interval '30 minutes'
         where "id" = $1`,
        [sessionId],
      );
      expect(await attempt(raw, NAMES)).toEqual({ rows: 0 });
    });
    expect(await look(visitor)).toBeNull();
  });

  it('ends also in the middle of a visit that has begun', async () => {
    const place = await newPlace();
    const { staffId, sessionId, accessId } = await opened(place);
    await rolledBack(raw, async () => {
      await actAsStaff(raw, staffId);
      await raw.query('select enter_support($1, $2, $3)', [accessId, sessionId, 'x']);
      await setTenant(raw, place.businessId);
      expect(await attempt(raw, NAMES)).toEqual({ rows: 1 });
      await inPlace(place, ({ tx }) =>
        tx.supportAccess.update({
          where: { id: accessId },
          data: { status: 'ended', endedByType: 'user', endedById: place.boss },
        }),
      );
      expect(await attempt(raw, NAMES)).toEqual({ rows: 0 });
    });
  });

  it('for reading changes nothing, and for writing only this business', async () => {
    const place = await newPlace();
    const write = async (visitor: Visitor) =>
      platform.withSupport({ ...visitor, what: 'test.edit' }, async (visit) => {
        await visit.scope.tx.$executeRaw`update "TestContact" set "name" = 'نو'`;
        await writeAudit(visit.scope, { action: 'test.edit', targetType: 'Test', targetId: 'x' });
        return visit.access.scope;
      });
    await expect(write(await opened(place))).rejects.toThrow();
    const other = await newPlace();
    expect(await write(await opened(place, 'write'))).toBe('write');
    const names = (businessId: string) =>
      inBusiness(owner, businessId, async () => (await owner.query(NAMES)).rows);
    expect(await names(place.businessId)).toMatchObject([{ name: 'نو' }]);
    expect(await names(other.businessId)).toMatchObject([{ name: 'سارا' }]);
    const lines = await inPlace(place, ({ tx }) =>
      tx.auditLog.findMany({ where: { action: 'test.edit' } }),
    );
    expect(lines).toMatchObject([{ actorType: 'support' }]);
  });

  it('opens only by an active owner of this active business', async () => {
    const place = await newPlace();
    const { businessId, boss } = place;
    const manager = await newMember(owner, businessId, { role: 'manager' });
    const stranger = (await newPlace()).boss;
    const open = (decidedById: string, more: object = {}) =>
      inPlace(place, ({ tx }) =>
        tx.supportAccess.create({
          data: { businessId, status: 'open', hours: 2, reason: 'کمک', decidedById, ...more },
        }),
      );
    for (const who of [manager, stranger]) await expect(open(who)).rejects.toThrow('active owner');
    for (const hours of [0, 73]) await expect(open(boss, { hours })).rejects.toThrow();
    const { id, endsAt } = await open(boss);
    expect(endsAt!.getTime() - Date.now()).toBeGreaterThan(1.9 * 3_600_000);
    expect(endsAt!.getTime() - Date.now()).toBeLessThanOrEqual(2 * 3_600_000 + 5_000);
    // An open one does not become longer or wider.
    for (const data of [{ hours: 72 }, { scope: 'write' as const }]) {
      await expect(
        inPlace(place, ({ tx }) => tx.supportAccess.update({ where: { id }, data })),
      ).rejects.toThrow('does not change');
    }
    // The application cannot say who helps, and the platform cannot open one.
    const staffId = await newStaff(owner);
    await expect(open(boss, { staffId, staffName: 'x' })).rejects.toThrow();
    await rolledBack(raw, async () => {
      await actAsStaff(raw, staffId);
      await setTenant(raw, businessId);
      for (const sql of [
        `update "SupportAccess" set "hours" = 72`,
        `insert into "SupportAccess" ("businessId", "status", "hours", "reason", "decidedById")
         values ('${businessId}', 'open', 2, 'test', '${boss}')`,
      ]) {
        expect(await attempt(raw, sql)).toEqual({ code: '42501' });
      }
    });
  });

  it('that an owner opened without a request is taken by one person', async () => {
    const place = await newPlace();
    const { businessId, boss } = place;
    const [one, two] = [await newStaff(owner), await newStaff(owner)];
    await newStaff(owner, { role: 'finance' });
    const { id } = await inPlace(place, ({ tx }) =>
      tx.supportAccess.create({
        data: { businessId, status: 'open', hours: 2, reason: 'کمک', decidedById: boss },
      }),
    );
    // The two and the owner, who may help.
    expect((await owner.query('select from "PlatformAlert"')).rowCount).toBe(3);
    const take = (who: string) => as(who, ({ takeSupport }) => takeSupport(id));
    expect((await Promise.all([take(one), take(two)])).toSorted()).toEqual([false, true]);
  });

  it('is asked for once at a time, and not in a suspended business', async () => {
    const place = await newPlace();
    const staffId = await newStaff(owner);
    const ask = () =>
      as(staffId, ({ requestSupport }) =>
        requestSupport({
          businessId: place.businessId,
          scope: 'read',
          hours: 4,
          reason: 'بررسی',
        }),
      );
    expect(await ask()).not.toBeNull();
    expect(await ask()).toBeNull();
    expect(await look({ staffId, sessionId: staffId, accessId: staffId })).toBeNull();
    await as(staffId, async ({ forBusiness }) => {
      const own = await forBusiness(place.businessId);
      await own.business.update({
        where: { id: place.businessId },
        data: { status: 'suspended' },
      });
    });
    const other = await newStaff(owner);
    const late = as(other, ({ requestSupport }) =>
      requestSupport({ businessId: place.businessId, scope: 'read', hours: 4, reason: 'بررسی' }),
    );
    expect(await late).toBeNull();
  });
});

describe('the platform and a business', () => {
  const setStatus = (
    staffId: string,
    businessId: string,
    status: 'active' | 'suspended' | 'closed',
  ) =>
    as(staffId, async (scope) => {
      const own = await scope.forBusiness(businessId);
      await own.business.update({ where: { id: businessId }, data: { status } });
      await writeBusinessAudit(scope, own, businessId, {
        action: `business.${status}`,
        targetType: 'Business',
        targetId: businessId,
      });
    });

  it('suspends it at once for everybody, and opens it again', async () => {
    const place = await newPlace();
    const staffId = await newStaff(owner);
    expect(await inPlace(place, accessOf)).not.toBeNull();
    await setStatus(staffId, place.businessId, 'suspended');
    expect(await inPlace(place, accessOf)).toBeNull();
    await setStatus(staffId, place.businessId, 'active');
    expect(await inPlace(place, accessOf)).not.toBeNull();
    const lines = await inPlace(place, ({ tx }) =>
      tx.auditLog.findMany({ where: { actorType: 'support' }, orderBy: { id: 'asc' } }),
    );
    expect(lines.map(({ action }) => action)).toEqual(['business.suspended', 'business.active']);
  });

  it('changes only the one of the transaction', async () => {
    const [place, other] = [await newPlace(), await newPlace()];
    const staffId = await newStaff(owner);
    await as(staffId, async ({ forBusiness }) => {
      const own = await forBusiness(place.businessId);
      const all = await own.business.updateMany({ data: { status: 'suspended' } });
      expect(all.count).toBe(1);
      const more = {
        where: { businessId: other.businessId },
        data: { status: 'ended' as const },
      };
      expect((await own.subscription.updateMany(more)).count).toBe(0);
      await expect(forBusiness(other.businessId)).rejects.toThrow('another business');
    });
    expect(await inPlace(other, accessOf)).not.toBeNull();
    // Without the choice of a business nothing changes.
    await as(staffId, async ({ tx }) => {
      expect((await tx.business.updateMany({ data: { status: 'suspended' } })).count).toBe(0);
    });
  });

  it('is found by its name, its id, and its owner; the list has no content', async () => {
    const phone = newPhone();
    const { userId } = await app.signIn(phone);
    await owner.query(`update "User" set "name" = 'نگار پلتفرمی' where "id" = $1`, [userId]);
    const { businessId } = await createBusiness(db, {
      userId,
      name: 'گل‌فروشی آزمون پلتفرم',
      region: 'iran',
      industry: 'clinic',
      branch: 'یک',
    });
    const staffId = await newStaff(owner);
    const find = (search: string) =>
      as(staffId, (scope) => scope.businesses({ search, limit: 10 }));
    for (const text of ['آزمون پلتفرم', businessId, 'نگار پلتفرمی', phone]) {
      const found = await find(text);
      expect(found, text).toMatchObject([{ id: businessId, members: 1, branches: 1 }]);
    }
    expect(await find('هیچ‌جا ۱۲۳')).toEqual([]);
    expect(await as(staffId, ({ owners }) => owners(businessId))).toMatchObject([
      { userId, phone },
    ]);
    expect(await as(staffId, ({ account }) => account(phone))).toMatchObject({ userId, owns: 1 });
  });

  it('makes one for a number, which then finds it after the sign-in', async () => {
    const staffId = await newStaff(owner);
    const phone = newPhone();
    const businessId = await platform.newId();
    const NEW = { phone, owner: 'رها', name: 'نو', region: 'iran' as const, industry: 'clinic' };
    const made = await as(staffId, async (scope) => {
      await scope.forBusiness(businessId);
      return scope.createBusiness({ ...NEW, branch: 'یک' });
    });
    const customer = await app.signIn(phone);
    expect(customer.userId).toBe(made.userId);
    expect(await inPlace({ businessId, boss: made.userId }, accessOf)).toMatchObject({
      role: 'owner',
    });
    // Not without a person of the platform.
    await expect(
      platform.withPlatform({ type: 'system', id: 'x' }, async (scope) => {
        await scope.forBusiness(await platform.newId());
        return scope.createBusiness({ ...NEW, branch: 'یک' });
      }),
    ).rejects.toThrow();
  });
});

describe('the account of a person', () => {
  const set = (staffId: string, userId: string, status: 'active' | 'disabled') =>
    as(staffId, ({ setAccountStatus }) => setAccountStatus(userId, status));

  it('closes with all its sessions, and they stay ended', async () => {
    const staffId = await newStaff(owner);
    const { userId, token } = await app.signIn(newPhone());
    expect(await set(staffId, userId, 'disabled')).toBe(true);
    expect(await set(staffId, userId, 'disabled')).toBe(false);
    expect(await app.sessions.open(token)).toBeNull();
    expect(await set(staffId, userId, 'active')).toBe(true);
    expect(await app.sessions.open(token)).toBeNull();
  });

  it('of the last owner stays, until there is another one or the business is suspended', async () => {
    const staffId = await newStaff(owner);
    const { businessId, boss } = await newPlace();
    await expect(set(staffId, boss, 'disabled')).rejects.toThrow('last_owner');
    const status = (value: 'active' | 'suspended') =>
      as(staffId, async ({ forBusiness }) => {
        const own = await forBusiness(businessId);
        await own.business.update({ where: { id: businessId }, data: { status: value } });
      });
    await status('suspended');
    expect(await set(staffId, boss, 'disabled')).toBe(true);
    // Nobody could sign in there.
    await expect(status('active')).rejects.toThrow('last_owner');
    await set(staffId, boss, 'active');
    await status('active');

    const second = await newMember(owner, businessId, { role: 'owner' });
    const both = await Promise.allSettled([
      set(staffId, boss, 'disabled'),
      set(staffId, second, 'disabled'),
    ]);
    expect(both.map((result) => result.status).toSorted()).toEqual(['fulfilled', 'rejected']);
  });
});

it('a person owns at most five open businesses, also with many requests at once', async () => {
  const userId = await newUser(owner);
  const make = () =>
    createBusiness(db, {
      userId,
      name: 'یکی',
      region: 'international',
      industry: 'clinic',
      branch: 'یک',
    });
  const results = await Promise.allSettled(Array.from({ length: MAX_OWN + 2 }, make));
  const made = results.flatMap((one) => (one.status === 'fulfilled' ? [one.value] : []));
  expect(made).toHaveLength(MAX_OWN);
  await expect(make()).rejects.toThrow('too_many_businesses');
  const staffId = await newStaff(owner);
  await as(staffId, async ({ forBusiness }) => {
    const own = await forBusiness(made[0]!.businessId);
    await own.business.update({
      where: { id: made[0]!.businessId },
      data: { status: 'closed' },
    });
  });
  await make();
});

it('a new number of an owner waits 72 hours, also of somebody who became one meanwhile', async () => {
  const userId = await newUser(owner);
  const add = (who: string, hours: number) =>
    attempt(
      owner,
      `insert into "PhoneChange" ("userId", "newPhone", "reason", "readyAt")
       values ($1, $2, 'change', clock_timestamp() + interval '${hours} hours 1 minute')`,
      [who, newPhone()],
    );
  const { boss } = await newPlace();
  await rolledBack(owner, async () => {
    for (const [who, hours, answer] of [
      [userId, 23, '23514'],
      [userId, 24, 1],
      [boss, 71, '23514'],
      [boss, 72, 1],
    ] as const) {
      await owner.query("select set_config('app.user_id', $1, true)", [who]);
      expect(await add(who, hours), `${hours}`).toEqual(
        typeof answer === 'number' ? { rows: answer } : { code: answer },
      );
    }
  });
});

it('an announcement shows only to the businesses it is for, while it runs', async () => {
  const staffId = await newStaff(owner);
  const place = await newPlace();
  const plan = async (code: string) =>
    (await owner.query('select "id"::text from "Plan" where "code" = $1', [code])).rows[0].id;
  const [free, basic] = [await plan('free'), await plan('basic')];
  const hour = (n: number) => new Date(Date.now() + n * 3_600_000);
  const BASE = {
    kind: 'news' as const,
    titleEn: 'x',
    textFa: 'x',
    textEn: 'x',
    startsAt: hour(-1),
    publishedAt: hour(-1),
    createdById: staffId,
  };
  await as(staffId, ({ tx }) =>
    tx.announcement.createMany({
      data: [
        { ...BASE, titleFa: 'all' },
        { ...BASE, titleFa: 'mine', regions: ['international'], planIds: [free] },
        { ...BASE, titleFa: 'draft', publishedAt: null },
        { ...BASE, titleFa: 'later', startsAt: hour(1) },
        { ...BASE, titleFa: 'over', startsAt: hour(-2), endsAt: hour(-1) },
        { ...BASE, titleFa: 'taken back', withdrawnAt: hour(0) },
        { ...BASE, titleFa: 'iran', regions: ['iran'] },
        { ...BASE, titleFa: 'basic', planIds: [basic] },
      ],
    }),
  );
  const seen = await inPlace(place, ({ tx }) =>
    tx.announcement.findMany({ where: { createdById: staffId }, orderBy: { id: 'asc' } }),
  );
  expect(seen.map(({ titleFa }) => titleFa)).toEqual(['all', 'mine']);
  await owner.query('alter table "Announcement" no force row level security');
  await owner.query('delete from "Announcement" where "createdById" = $1', [staffId]);
  await owner.query('alter table "Announcement" force row level security');
});
