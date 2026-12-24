import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { requireProof } from '@/lib/accounts/proof';
import { createBusiness } from '@/lib/business/create';
import { openPlatform, type MemberRole, type Platform, type PlatformScope } from '@/lib/db';
import type { TenantScope } from '@/lib/db';
import {
  askSupport,
  businessesToHelp,
  businessToHelp,
  endSupport as endOurs,
  listSupport,
  takeSupport,
} from '@/lib/platform/support';
import { visitBusiness } from '@/lib/platform/support/visit';
import {
  acceptSupport,
  endSupport,
  openNow,
  openSupport,
  refuseSupport,
  supportPage,
} from '@/lib/support/access';
import { connect, newUser, rolledBack, testDatabase, urls } from '../support/database';
import { newMember } from '../support/members';
import { emptyPlatform, newStaff, newStaffSession, type StaffInput } from '../support/platform';
import { startAt } from '../support/sign-in';

const platform = openPlatform(urls.platform, 4);
const db = testDatabase(4);
let owner: Client;

beforeAll(async () => {
  startAt(1200);
  owner = await connect('owner');
});
beforeEach(() => emptyPlatform(owner));
afterAll(async () => {
  await emptyPlatform(owner);
  for (const one of [platform, db]) await one.close();
  await owner.end();
});

const proofFor = (userId: string) =>
  requireProof({ sessionId: 's', userId, name: null, businessId: null, provedNow: true });

async function newPlace(name = 'کلینیک') {
  const boss = await newUser(owner);
  const { businessId } = await createBusiness(db, {
    userId: boss,
    name,
    region: 'international',
    industry: 'clinic',
    branch: 'یک',
  });
  const as = <T>(id: string, fn: (scope: TenantScope) => Promise<T>) =>
    db.withTenant({ businessId, actor: { type: 'user', id } }, fn);
  return {
    businessId,
    boss,
    as,
    byBoss: <T>(fn: (scope: TenantScope) => Promise<T>) => as(boss, fn),
    join: (role: MemberRole) => newMember(owner, businessId, { role }),
    actions: async () => {
      const rows = await as(boss, ({ tx }) =>
        tx.auditLog.findMany({ select: { action: true }, orderBy: { id: 'asc' } }),
      );
      return rows.map(({ action }) => action).filter((action) => action.startsWith('support'));
    },
  };
}
type Place = Awaited<ReturnType<typeof newPlace>>;

async function newHelper(input: StaffInput = {}) {
  const staffId = await newStaff(owner, input);
  const sessionId = await newStaffSession(owner, staffId);
  return {
    staffId,
    sessionId,
    run: <T>(fn: (scope: PlatformScope) => Promise<T>) =>
      platform.withPlatform({ type: 'support', id: staffId }, fn),
    visit: (accessId: string, by: Platform = platform) =>
      visitBusiness(by, { staffId, sessionId }, accessId),
  };
}
type Helper = Awaited<ReturnType<typeof newHelper>>;

const REASON = 'یکی از همکاران نمی‌تواند وارد شود';
const ask = ({ run }: Helper, { businessId }: Place, more = {}) =>
  run((scope) =>
    askSupport(scope, { businessId, scope: 'write', hours: 8, reason: REASON, ...more }),
  );
const accept = ({ boss, byBoss }: Place, id: string, more = {}) =>
  byBoss((scope) =>
    acceptSupport(scope, { id, hours: 8, scope: 'write', proof: proofFor(boss), ...more }),
  );
const open = ({ boss, byBoss }: Place, more = {}) =>
  byBoss((scope) =>
    openSupport(scope, { hours: 2, scope: 'read', reason: REASON, proof: proofFor(boss), ...more }),
  );
const alertsOf = (userId: string) =>
  rolledBack(owner, async () => {
    await owner.query("select set_config('app.user_id', $1, true)", [userId]);
    const { rows } = await owner.query('select "kind" from "Alert" order by "id"');
    return rows.map(({ kind }) => kind as string);
  });

describe('the owner of a business', () => {
  it('sees who asks and why, and gives less than was asked for', async () => {
    const [place, helper] = [await newPlace(), await newHelper()];
    const id = await ask(helper, place);
    const { waiting, open: none, canDecide } = await place.byBoss((scope) => supportPage(scope));
    expect({ canDecide, none }).toEqual({ canDecide: true, none: [] });
    expect(waiting).toMatchObject([
      { id, staffName: 'Test', reason: REASON, scope: 'write', hours: 8 },
    ]);
    await accept(place, id, { hours: 1, scope: 'read' });
    const page = await place.byBoss((scope) => supportPage(scope));
    expect(page.waiting).toEqual([]);
    expect(page.open).toMatchObject([{ id, scope: 'read', hours: 1 }]);
    const { decidedAt, endsAt } = page.open[0]!;
    expect(endsAt!.getTime() - decidedAt!.getTime()).toBe(60 * 60 * 1000);
    expect(await place.actions()).toEqual(['support_access.request', 'support_access.accept']);
  });

  it('cannot give more, and nothing changes without a proof or for a strange value', async () => {
    const [place, helper] = [await newPlace(), await newHelper()];
    const id = await ask(helper, place, { scope: 'read', hours: 2 });
    await expect(accept(place, id, { hours: 4, scope: 'read' })).rejects.toThrow('support.hours');
    await expect(accept(place, id, { hours: 2 })).rejects.toThrow('support.scope');
    await expect(accept(place, id, { hours: NaN, scope: 'read' })).rejects.toThrow('support.hours');
    const wish = { hours: 1, scope: 'read' };
    await expect(accept(place, id, { ...wish, proof: undefined })).rejects.toThrow('proof.needed');
    await expect(
      accept(place, id, { ...wish, proof: proofFor(await newUser(owner)) }),
    ).rejects.toThrow('proof.needed');
    await expect(open(place, { proof: undefined })).rejects.toThrow('proof.needed');
    await expect(open(place, { hours: 73 })).rejects.toThrow('support.hours');
    await expect(open(place, { hours: 1.5 })).rejects.toThrow('support.hours');
    await expect(open(place, { scope: 'all' })).rejects.toThrow('support.scope');
    await expect(open(place, { reason: ' . ' })).rejects.toThrow('support.reason');
    expect(await place.actions()).toEqual(['support_access.request']);
  });

  it('refuses, and an answered request cannot be answered again', async () => {
    const [place, helper] = [await newPlace(), await newHelper()];
    const id = await ask(helper, place);
    await place.byBoss((scope) => refuseSupport(scope, id));
    await expect(accept(place, id)).rejects.toThrow('support.over');
    await expect(place.byBoss((scope) => refuseSupport(scope, id))).rejects.toThrow('support.over');
    expect((await place.byBoss((scope) => supportPage(scope))).past).toMatchObject([
      { id, status: 'refused' },
    ]);
  });

  it('decides once when two do it at the same time', async () => {
    const [place, helper] = [await newPlace(), await newHelper()];
    const id = await ask(helper, place);
    const both = await Promise.allSettled([
      accept(place, id),
      place.byBoss((scope) => refuseSupport(scope, id)),
    ]);
    expect(both.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    const twice = await newPlace();
    const opens = await Promise.allSettled([open(twice), open(twice)]);
    expect(opens.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(await twice.actions()).toEqual(['support_access.open']);
  });

  it('is alone with this right; others with the log only look, and the rest see nothing', async () => {
    const [place, helper] = [await newPlace(), await newHelper()];
    const id = await ask(helper, place);
    for (const role of ['manager', 'seller', 'accountant'] as const) {
      const userId = await place.join(role);
      const own = <T>(fn: (scope: TenantScope) => Promise<T>) => place.as(userId, fn);
      const proof = proofFor(userId);
      for (const work of [
        () => own((s) => acceptSupport(s, { id, hours: 1, scope: 'read', proof })),
        () => own((s) => refuseSupport(s, id)),
        () => own((s) => openSupport(s, { hours: 1, scope: 'read', reason: REASON, proof })),
        () => own((s) => endSupport(s, id)),
      ]) {
        await expect(work()).rejects.toThrow('access.denied');
      }
      const page = own((scope) => supportPage(scope));
      if (role === 'manager') expect(await page).toMatchObject({ canDecide: false, open: [] });
      else await expect(page).rejects.toThrow('access.denied');
    }
  });

  it('finds nothing of another business', async () => {
    const [place, other, helper] = [await newPlace(), await newPlace(), await newHelper()];
    const id = await ask(helper, place);
    await expect(accept(other, id)).rejects.toThrow('not_found');
    await expect(other.byBoss((scope) => refuseSupport(scope, id))).rejects.toThrow('not_found');
    await accept(place, id);
    await expect(other.byBoss((scope) => endSupport(scope, id))).rejects.toThrow('not_found');
    await expect(other.byBoss((scope) => endSupport(scope, 'x'))).rejects.toThrow('not_found');
    expect(await other.byBoss((scope) => supportPage(scope))).toMatchObject({
      waiting: [],
      open: [],
      past: [],
    });
    expect((await other.byBoss(openNow)).rows).toEqual([]);
  });

  it('shows the line to everybody of the business until the end, and who may end it', async () => {
    const [place, helper] = [await newPlace(), await newHelper()];
    const id = await ask(helper, place);
    expect((await place.byBoss(openNow)).rows).toEqual([]);
    await accept(place, id);
    expect(await place.byBoss(openNow)).toMatchObject({ canEnd: true, rows: [{ id }] });
    const seller = await place.join('seller');
    expect(await place.as(seller, openNow)).toMatchObject({ canEnd: false, rows: [{ id }] });
    expect(await place.as(await newUser(owner), openNow)).toEqual({ canEnd: false, rows: [] });
    await place.byBoss((scope) => endSupport(scope, id));
    expect((await place.byBoss(openNow)).rows).toEqual([]);
    await expect(place.byBoss((scope) => endSupport(scope, id))).rejects.toThrow('support.over');
  });

  it('shows an access whose time ran out as over, without anybody ending it', async () => {
    const [place, helper] = [await newPlace(), await newHelper()];
    const id = await ask(helper, place);
    await accept(place, id);
    await expire(place, id);
    const page = await place.byBoss((scope) => supportPage(scope));
    expect(page.open).toEqual([]);
    expect(page.past).toMatchObject([{ id, status: 'open' }]);
    expect((await place.byBoss(openNow)).rows).toEqual([]);
    await expect(place.byBoss((scope) => endSupport(scope, id))).rejects.toThrow('support.over');
    expect(await helper.visit(id)).toBeNull();
    const list = await helper.run(listSupport);
    expect(list.mine).toEqual([]);
    expect(list.past).toMatchObject([{ id }]);
    await expect(helper.run((scope) => endOurs(scope, id))).rejects.toThrow('support.over');
  });

  it('reads every visit, page by page', async () => {
    const [place, helper] = [await newPlace(), await newHelper()];
    const id = await ask(helper, place);
    await accept(place, id);
    for (let i = 0; i < 31; i++) await helper.visit(id);
    const first = (await place.byBoss((scope) => supportPage(scope))).visits;
    expect(first.rows).toHaveLength(30);
    expect(first.rows[0]).toMatchObject({ staffName: 'Test', what: 'overview' });
    expect(first.newer).toBeUndefined();
    const second = (await place.byBoss((s) => supportPage(s, { older: first.older }))).visits;
    expect(second.rows).toHaveLength(1);
    expect(second.older).toBeUndefined();
    const back = (await place.byBoss((s) => supportPage(s, { newer: second.newer }))).visits;
    expect(back.rows).toEqual(first.rows);
  });
});

/** Puts the end into the past, as the clock would. Only the owner of the tables can. */
async function expire({ businessId }: Place, id: string) {
  await owner.query('begin');
  await owner.query(`select set_config('app.tenant_id', $1, true)`, [businessId]);
  await owner.query('alter table "SupportAccess" disable trigger user');
  const { rowCount } = await owner.query(
    `update "SupportAccess" set "decidedAt" = now() - interval '2 days',
       "endsAt" = now() - interval '1 minute' where "id" = $1`,
    [id],
  );
  await owner.query('alter table "SupportAccess" enable trigger user');
  await owner.query('commit');
  expect(rowCount).toBe(1);
}

describe('our support', () => {
  it('finds only active businesses, and asks each only once at a time', async () => {
    const [place, helper] = [await newPlace('کافه‌ی آزمایش ۳۴۰'), await newHelper()];
    const { businessId } = place;
    const find = (typed: string) => helper.run((scope) => businessesToHelp(scope, typed));
    expect(await find('آزمایش ۳۴۰')).toMatchObject([{ id: businessId }]);
    expect(await find(businessId)).toMatchObject([{ id: businessId }]);
    expect(await find('  ')).toEqual([]);
    expect(await helper.run((scope) => businessToHelp(scope, businessId))).toMatchObject({
      id: businessId,
    });
    for (const id of ['x', helper.staffId]) {
      await expect(helper.run((scope) => businessToHelp(scope, id))).rejects.toThrow('not_found');
    }
    await ask(helper, place);
    await expect(ask(helper, place)).rejects.toThrow('support.cannot_ask');
    await expect(ask(helper, place, { businessId: 'x' })).rejects.toThrow('not_found');
    await expect(ask(helper, place, { reason: '' })).rejects.toThrow('support.reason');
    expect((await alertsOf(place.boss)).filter((kind) => kind === 'support_requested')).toEqual([
      'support_requested',
    ]);
    const { rows } = await owner.query(
      `select "action", "targetId", "after" from "PlatformAuditLog" where "actorId" = $1`,
      [helper.staffId],
    );
    expect(rows).toMatchObject([
      { action: 'support_access.request', targetId: businessId, after: { hours: 8 } },
    ]);
  });

  it('does not let finance in, and hides what belongs to colleagues', async () => {
    const [place, helper] = [await newPlace(), await newHelper()];
    const [finance, colleague] = [await newHelper({ role: 'finance' }), await newHelper()];
    const boss = await newHelper({ role: 'owner' });
    const id = await ask(helper, place);
    await accept(place, id);
    for (const work of [
      () => finance.run(listSupport),
      () => ask(finance, place),
      () => finance.run((scope) => businessesToHelp(scope, 'x')),
      () => finance.run((scope) => takeSupport(scope, id)),
      () => finance.visit(id),
    ]) {
      await expect(work()).rejects.toThrow('access.denied');
    }
    expect(await colleague.run(listSupport)).toMatchObject({ mine: [], free: [], others: [] });
    await expect(colleague.run((s) => takeSupport(s, id))).rejects.toThrow('not_found');
    await expect(colleague.run((s) => endOurs(s, id))).rejects.toThrow('not_found');
    expect(await colleague.visit(id)).toBeNull();
    // An owner of the platform sees and ends it, but does not come in with it.
    const [row] = (await boss.run(listSupport)).others;
    expect(row).toMatchObject({ id, canEnd: true, canEnter: false, canTake: false });
    expect(await boss.visit(id)).toBeNull();
    await boss.run((scope) => endOurs(scope, id));
    expect(await helper.visit(id)).toBeNull();
    expect(await alertsOf(place.boss)).toContain('support_ended');
  });

  it('takes an access that the owner opened, and only one of us gets it', async () => {
    const [place, one, two] = [await newPlace(), await newHelper(), await newHelper()];
    const id = await open(place);
    await expect(open(place)).rejects.toThrow('support.open_already');
    expect((await one.run(listSupport)).free).toMatchObject([{ id, canTake: true, canEnd: false }]);
    await expect(one.run((scope) => endOurs(scope, id))).rejects.toThrow('access.denied');
    expect(await one.visit(id)).toBeNull();
    const both = await Promise.allSettled(
      [one, two].map(({ run }) => run((scope) => takeSupport(scope, id))),
    );
    expect(both.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    const seen = await Promise.all([one.visit(id), two.visit(id)]);
    expect(seen.filter(Boolean)).toHaveLength(1);
    expect(await place.actions()).toEqual(['support_access.open', 'support_access.take']);
  });

  it('sees this one business inside, and the owner reads it', async () => {
    const [place, other, helper] = [await newPlace('یک'), await newPlace('دو'), await newHelper()];
    await place.join('seller');
    await other.byBoss(({ tx, businessId }) =>
      tx.moduleSwitch.create({ data: { businessId, module: 'support', isOn: false } }),
    );
    const id = await ask(helper, place, { scope: 'read' });
    expect(await helper.visit(id)).toBeNull();
    await accept(place, id, { scope: 'read' });
    const visit = await helper.visit(id);
    expect(visit).toMatchObject({
      businessName: 'یک',
      access: { scope: 'read' },
      found: { industry: 'clinic', region: 'international', members: 2, branches: 1 },
    });
    const { visits } = await place.byBoss((scope) => supportPage(scope));
    expect(visits.rows).toMatchObject([{ what: 'overview' }]);
    expect((await other.byBoss((scope) => supportPage(scope))).visits.rows).toEqual([]);
  });

  it('gets nothing when the owner ends the access in the middle of the look', async () => {
    const [place, helper] = [await newPlace(), await newHelper()];
    const id = await ask(helper, place);
    await accept(place, id);
    const slow: Platform = {
      ...platform,
      withSupport: (visit, fn) =>
        platform.withSupport(visit, async (inside) => {
          await place.byBoss((scope) => endSupport(scope, id));
          return fn(inside);
        }),
    };
    expect(await helper.visit(id, slow)).toBeNull();
  });

  it('gives an access back, and takes a request back without alarm', async () => {
    const [place, helper] = [await newPlace(), await newHelper()];
    const first = await ask(helper, place);
    await helper.run((scope) => endOurs(scope, first));
    expect(await alertsOf(place.boss)).not.toContain('support_ended');
    await expect(accept(place, first)).rejects.toThrow('support.over');
    const second = await ask(helper, place);
    await accept(place, second);
    await helper.run((scope) => endOurs(scope, second));
    expect((await alertsOf(place.boss)).at(-1)).toBe('support_ended');
    expect(await helper.visit(second)).toBeNull();
    await expect(helper.run((scope) => endOurs(scope, second))).rejects.toThrow('support.over');
  });
});
