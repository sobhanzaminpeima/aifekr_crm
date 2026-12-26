import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { accessOf } from '@/lib/access';
import { supportContact } from '@/lib/announcements/contact';
import { createBusiness } from '@/lib/business/create';
import { modulesOn } from '@/lib/business/modules';
import { openPlatform, type PlatformRole, type PlatformScope } from '@/lib/db';
import { flagIsOn } from '@/lib/flags';
import { currentPlan } from '@/lib/plans/current';
import { limitOf } from '@/lib/plans/limits';
import { decideApproval } from '@/lib/platform/approvals';
import { findAccount, setAccount } from '@/lib/platform/business/accounts';
import {
  addNote,
  chooseFlag,
  createForCustomer,
  removeNote,
  setModule,
} from '@/lib/platform/business/change';
import { listBusinesses, readBusiness } from '@/lib/platform/business/look';
import { changePlan, setLimit } from '@/lib/platform/business/plan';
import {
  askToClose,
  closeBusiness,
  reopenBusiness,
  suspendBusiness,
} from '@/lib/platform/business/status';
import { saveFlag } from '@/lib/platform/product/flags';
import { platformProofOf } from '@/lib/platform/proof';
import { connect, testDatabase, urls } from '../support/database';
import { inBusiness, newMember } from '../support/members';
import { emptyPlatform, newStaff } from '../support/platform';
import { newPhone, signInTools, startAt } from '../support/sign-in';

const PLAN = {
  free: '01900000-0000-7000-8000-000000000101',
  basic: '01900000-0000-7000-8000-000000000102',
};
const platform = openPlatform(urls.platform, 4);
const db = testDatabase(4);
const app = signInTools(db);
let owner: Client;
let staff: Record<PlatformRole, string>;

beforeAll(async () => {
  owner = await connect('owner');
  startAt(1300);
});
beforeEach(async () => {
  await emptyPlatform(owner);
  await owner.query('delete from "FeatureFlagChoice"');
  await owner.query('delete from "FeatureFlag"');
  staff = {
    owner: await newStaff(owner, { role: 'owner' }),
    support: await newStaff(owner, { role: 'support' }),
    finance: await newStaff(owner, { role: 'finance' }),
    technical: await newStaff(owner, { role: 'technical' }),
  };
});
afterAll(async () => {
  await emptyPlatform(owner);
  for (const one of [platform, db]) await one.close();
  await owner.end();
});

const as = <T>(role: PlatformRole, fn: (scope: PlatformScope) => Promise<T>) =>
  platform.withPlatform({ type: 'support', id: staff[role] }, fn);
const proofOf = (role: PlatformRole) =>
  platformProofOf({
    sessionId: 's',
    staffId: staff[role],
    name: 'x',
    role,
    isEmergency: false,
    provedNow: true,
  });

async function newPlace(name = 'کافه رز') {
  const phone = newPhone();
  const { userId } = await app.signIn(phone);
  const { businessId } = await createBusiness(db, {
    userId,
    name,
    region: 'iran',
    industry: 'clinic',
    branch: 'یک',
  });
  return { id: businessId, boss: userId, phone };
}
const inPlace = <T>(id: string, userId: string, fn: Parameters<typeof db.withTenant<T>>[1]) =>
  db.withTenant({ businessId: id, actor: { type: 'user', id: userId } }, fn);

const platformLog = async (id: string, action: string) =>
  (
    await owner.query(
      `select "actorId", "after" from "PlatformAuditLog"
       where "targetId" = $1 and "action" = $2 order by "id"`,
      [id, action],
    )
  ).rows;
const businessLog = (id: string, action: string) =>
  inBusiness(
    owner,
    id,
    async () =>
      (
        await owner.query(
          `select "actorId", "after" from "AuditLog" where "action" = $1 order by "id"`,
          [action],
        )
      ).rows,
  );
/** Alerts belong to one person, so they are read as this person. */
const alertsOf = async (userId: string): Promise<string[]> => {
  await owner.query('begin');
  await owner.query("select set_config('app.user_id', $1, true)", [userId]);
  const { rows } = await owner.query('select "kind" from "Alert" order by "id"');
  await owner.query('commit');
  return rows.map(({ kind }) => kind);
};

describe('finding a business', () => {
  it('by name, id, name of the owner and the whole number, in any writing', async () => {
    const { id, boss, phone } = await newPlace('آبنبات چوبی');
    await owner.query(`update "User" set "name" = 'نگار صبوری' where "id" = $1`, [boss]);
    const find = async (search: string) =>
      (await as('finance', (scope) => listBusinesses(scope, { search }))).rows.map((row) => row.id);
    expect(await find('نبات')).toContain(id);
    expect(await find(id)).toEqual([id]);
    expect(await find('صبوری')).toContain(id);
    expect(await find(phone)).toEqual([id]);
    expect(await find(`00${phone.slice(1)}`)).toEqual([id]);
    // A part of a number finds nobody.
    expect(await find(phone.slice(0, -2))).toEqual([]);
  });

  it('filters by status, plan, region and subscription, and goes on where the page ended', async () => {
    const { id } = await newPlace();
    const rows = async (filter: Parameters<typeof listBusinesses>[1]) =>
      (await as('support', (scope) => listBusinesses(scope, filter))).rows.map((row) => row.id);
    expect(await rows({ search: id, status: 'active', planId: PLAN.free })).toEqual([id]);
    expect(await rows({ search: id, status: 'suspended' })).toEqual([]);
    expect(await rows({ search: id, planId: PLAN.basic })).toEqual([]);
    const [own] = (await as('support', (scope) => listBusinesses(scope, { search: id }))).rows;
    const { region, subscriptionStatus } = own!;
    expect(await rows({ search: id, region, subscription: subscriptionStatus! })).toEqual([id]);
    const elsewhere = region === 'iran' ? 'international' : 'iran';
    expect(await rows({ search: id, region: elsewhere })).toEqual([]);
    expect(await rows({ search: id, subscription: 'ended' })).toEqual([]);
    expect(await rows({ search: id, before: id })).toEqual([]);
    // Something unknown counts as no filter.
    expect(await rows({ search: id, status: 'x', planId: 'x', before: 'x' })).toEqual([id]);
  });

  it('a business named like the id of another one does not take its place', async () => {
    const { id } = await newPlace('یک');
    await newPlace(id);
    expect((await as('owner', (scope) => readBusiness(scope, id))).row.name).toBe('یک');
  });

  it('an unknown one and a wrong id get the same answer', async () => {
    for (const id of ['x', crypto.randomUUID()]) {
      await expect(as('owner', (scope) => readBusiness(scope, id))).rejects.toThrow('not_found');
    }
  });
});

describe('the page of one business', () => {
  it('shows account and usage, and to each role only what is theirs', async () => {
    const { id, phone } = await newPlace();
    await as('support', (scope) => addNote(scope, { id, text: 'فردا زنگ بزنیم' }));
    const support = await as('support', (scope) => readBusiness(scope, id));
    expect(support.owners.map((one) => one.phone)).toEqual([phone]);
    expect(support.notes.map(({ text }) => text)).toEqual(['فردا زنگ بزنیم']);
    expect(support.limits.map(({ name, used, own }) => [name, used, own])).toEqual([
      ['users', 1, null],
      ['customers', null, null],
      ['credits', 0, null],
      ['automations', null, null],
      ['advice', null, null],
      ['api_calls', null, null],
    ]);
    expect(support.counting?.id).toBe(PLAN.free);
    expect(support.rights).toMatchObject({ suspend: true, plan: false, close: false });
    const technical = await as('technical', (scope) => readBusiness(scope, id));
    expect(technical.owners.map((one) => one.phone)).toEqual([null]);
    expect(technical.notes).toEqual([]);
  });

  it('the history goes on where the page ended', async () => {
    const { id } = await newPlace();
    for (let i = 0; i < 21; i++) {
      await as('support', (scope) => setModule(scope, { id, module: 'shop', isOn: i % 2 === 0 }));
    }
    const first = (await as('owner', (scope) => readBusiness(scope, id))).history;
    expect(first.lines).toHaveLength(20);
    const second = (await as('owner', (scope) => readBusiness(scope, id, first.next!))).history;
    expect(second.lines).toHaveLength(1);
    expect(second.next).toBeNull();
    expect(first.lines.map((line) => line.id)).not.toContain(second.lines[0]!.id);
  });
});

describe('a business for a customer', () => {
  const input = async () => ({
    id: await platform.newId(),
    phone: `00${newPhone().slice(1)}`,
    owner: 'سارا',
    name: 'گل‌فروشی',
    region: 'iran' as const,
    industry: 'trading',
    branch: 'مرکزی',
  });

  it('belongs to the person with this number, once also when sent twice', async () => {
    const wanted = await input();
    await as('support', (scope) => createForCustomer(scope, wanted));
    await as('support', (scope) => createForCustomer(scope, wanted));
    const page = await as('support', (scope) => readBusiness(scope, wanted.id));
    expect(page.owners).toMatchObject([{ name: 'سارا' }]);
    expect(page.row).toMatchObject({ name: 'گل‌فروشی', members: 1, branches: 1 });
    expect(await platformLog(wanted.id, 'business.create')).toHaveLength(1);
  });

  it('is refused for other roles and wrong fields', async () => {
    const wanted = await input();
    const make = (role: PlatformRole, change: object) =>
      as(role, (scope) => createForCustomer(scope, { ...wanted, ...change }));
    await expect(make('finance', {})).rejects.toThrow('access.denied');
    await expect(make('support', { phone: '021 88 77 66 55' })).rejects.toThrow('business.phone');
    await expect(make('support', { owner: ' ' })).rejects.toThrow('business.owner');
    await expect(make('support', { name: '' })).rejects.toThrow('business.name');
    await expect(make('support', { industry: 'x' })).rejects.toThrow('business.industry');
  });
});

describe('suspending and opening', () => {
  const reason = 'سه ماه پرداخت نشده';

  it('ends every access at once, keeps the data, tells the owners and writes both logs', async () => {
    const { id, boss } = await newPlace();
    const other = await newPlace('دیگری');
    const accessId = await as('support', (scope) =>
      scope.requestSupport({ businessId: id, scope: 'read', hours: 1, reason: 'کمک' }),
    );
    expect(accessId).toBeTruthy();
    await as('support', (scope) => suspendBusiness(scope, { id, reason }, proofOf('support')));

    expect(await inPlace(id, boss, accessOf)).toBeNull();
    // Whom to call can still be read, for the page that says it.
    expect(await inPlace(id, boss, supportContact)).toEqual({ phone: null, email: null });
    expect(await inPlace(other.id, other.boss, accessOf)).not.toBeNull();
    const { rows } = await inBusiness(owner, id, () =>
      owner.query('select "status" from "SupportAccess"'),
    );
    expect(rows).toEqual([{ status: 'withdrawn' }]);
    expect(await alertsOf(boss)).toContain('business_suspended');
    for (const log of [platformLog, businessLog]) {
      const [line] = await log(id, 'business.suspend');
      expect(line).toMatchObject({ actorId: staff.support, after: { reason, supportEnded: 1 } });
    }
    await expect(
      as('support', (scope) => suspendBusiness(scope, { id, reason }, proofOf('support'))),
    ).rejects.toThrow('business.already');

    await as('support', (scope) => reopenBusiness(scope, { id, reason }, proofOf('support')));
    expect((await inPlace(id, boss, accessOf))?.role).toBe('owner');
    expect(await alertsOf(boss)).toContain('business_opened');
  });

  it('is refused without the right, a proof, a reason or a business', async () => {
    const { id } = await newPlace();
    const tryIt = (role: PlatformRole, input: { id: string; reason: string }, proof = true) =>
      as(role, (scope) => suspendBusiness(scope, input, proof ? proofOf(role) : undefined));
    await expect(tryIt('finance', { id, reason })).rejects.toThrow('access.denied');
    await expect(tryIt('support', { id, reason }, false)).rejects.toThrow('proof.needed');
    await expect(tryIt('support', { id, reason: ' x ' })).rejects.toThrow('business.reason');
    await expect(tryIt('support', { id: crypto.randomUUID(), reason })).rejects.toThrow(
      'not_found',
    );
    expect((await as('owner', (scope) => readBusiness(scope, id))).row.status).toBe('active');
  });

  it('two at once: only one of them does it', async () => {
    const { id, boss } = await newPlace();
    const results = await Promise.allSettled(
      (['support', 'owner'] as const).map((role) =>
        as(role, (scope) => suspendBusiness(scope, { id, reason }, proofOf(role))),
      ),
    );
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect((await alertsOf(boss)).filter((kind) => kind === 'business_suspended')).toHaveLength(1);
  });

  it('does not open without an active owner', async () => {
    const { id, phone } = await newPlace();
    await as('support', (scope) => suspendBusiness(scope, { id, reason }, proofOf('support')));
    await as('support', (scope) =>
      setAccount(scope, { phone, isOpen: false, reason }, proofOf('support')),
    );
    await expect(
      as('support', (scope) => reopenBusiness(scope, { id, reason }, proofOf('support'))),
    ).rejects.toThrow('staff.last_owner');
  });
});

describe('closing', () => {
  const reason = 'پایان قرارداد';
  const close = (id: string, typed: string, role: PlatformRole = 'owner') =>
    as(role, (scope) => closeBusiness(scope, { id, typed, reason }, proofOf(role)));

  it('with the typed name; alone when nobody else could decide', async () => {
    const { id, boss } = await newPlace('کافه بسته');
    await emptyPlatform(owner);
    staff.owner = await newStaff(owner, { role: 'owner' });
    await expect(close(id, 'کافه')).rejects.toThrow('business.typed');
    await expect(
      as('owner', (scope) => closeBusiness(scope, { id, typed: 'کافه بسته', reason })),
    ).rejects.toThrow('proof.needed');
    await close(id, 'کافه بسته');
    expect(await inPlace(id, boss, accessOf)).toBeNull();

    // Nothing but opening is possible now, and only for who may close.
    await expect(
      as('owner', (scope) =>
        setLimit(scope, { id, name: 'users', value: 5, reason }, proofOf('owner')),
      ),
    ).rejects.toThrow('business.is_closed');
    await as('owner', (scope) => reopenBusiness(scope, { id, reason }, proofOf('owner')));
    expect(await inPlace(id, boss, accessOf)).not.toBeNull();
  });

  it('needs the yes of a second person for exactly this business', async () => {
    const second = await newStaff(owner, { role: 'owner' });
    const { id, boss } = await newPlace('الف');
    await expect(close(id, 'الف', 'support')).rejects.toThrow('access.denied');
    const other = await newPlace('ب');
    await expect(close(id, 'الف')).rejects.toThrow('approval.needed');
    const state = async (business: string) =>
      (await as('owner', (scope) => readBusiness(scope, business))).closing;
    expect(await state(id)).toBe('needed');
    await as('owner', (scope) => askToClose(scope, { id, reason }, proofOf('owner')));
    expect(await state(id)).toBe('waiting');
    await expect(close(id, 'الف')).rejects.toThrow('approval.needed');
    const { rows } = await owner.query('select "id"::text from "PlatformApproval"');
    await platform.withPlatform({ type: 'support', id: second }, (scope) =>
      decideApproval(
        scope,
        { id: rows[0].id, yes: true },
        platformProofOf({
          sessionId: 's',
          staffId: second,
          name: 'x',
          role: 'owner',
          isEmergency: false,
          provedNow: true,
        }),
      ),
    );
    expect(await state(id)).toBe('approved');
    await expect(close(other.id, 'ب')).rejects.toThrow('approval.needed');
    await close(id, 'الف');
    expect(await alertsOf(boss)).toContain('business_closed');
    expect(await alertsOf(boss)).not.toContain('business_suspended');
    const [line] = await platformLog(id, 'business.close');
    expect(line.after.approvalId).toBe(rows[0].id);
    await expect(
      as('support', (scope) => reopenBusiness(scope, { id, reason }, proofOf('support'))),
    ).rejects.toThrow('access.denied');
  });
});

describe('plan, price and limits', () => {
  const reason = 'توافق تلفنی';
  const change = (id: string, input: object, role: PlatformRole = 'finance', proof = true) =>
    as(role, (scope) =>
      changePlan(
        scope,
        {
          id,
          planId: PLAN.basic,
          price: 'month',
          status: 'active',
          endsAt: null,
          reason,
          ...input,
        },
        proof ? proofOf(role) : undefined,
      ),
    );

  it('changes the plan with the price of now, and tells the owners', async () => {
    const { id, boss } = await newPlace();
    await change(id, {});
    expect((await inPlace(id, boss, currentPlan)).planId).toBe(PLAN.basic);
    const page = await as('finance', (scope) => readBusiness(scope, id));
    expect(page.subscription?.agreed?.price.currency).toBe('IRR');
    expect(typeof page.subscription?.agreed?.price.amount).toBe('bigint');
    expect(await alertsOf(boss)).toContain('plan_changed');
    expect((await businessLog(id, 'business.plan'))[0].after).toMatchObject({
      plan: 'basic',
      reason,
    });
    await expect(change(id, {})).rejects.toThrow('business.already');
  });

  it('is refused without the right, a proof, or with a choice that does not fit', async () => {
    const { id } = await newPlace();
    await expect(change(id, {}, 'support')).rejects.toThrow('access.denied');
    await expect(change(id, {}, 'finance', false)).rejects.toThrow('proof.needed');
    await expect(change(id, { price: 'keep' })).rejects.toThrow('plan.price_choice');
    await expect(change(id, { status: 'trial' })).rejects.toThrow('plan.trial_end');
    await expect(change(id, { planId: 'x' })).rejects.toThrow('plan.unknown');
  });

  it('an ended subscription falls back to the default plan', async () => {
    const { id, boss } = await newPlace();
    await change(id, {});
    await change(id, { price: 'keep', status: 'ended' });
    expect((await inPlace(id, boss, currentPlan)).planId).toBe(PLAN.free);
    const page = await as('finance', (scope) => readBusiness(scope, id));
    expect(page.counting?.id).toBe(PLAN.free);
  });

  it('an own limit wins, without a limit too, and goes away again', async () => {
    const { id, boss } = await newPlace();
    const other = await newPlace('دیگری');
    const before = await inPlace(id, boss, (scope) => limitOf(scope, 'users'));
    const set = (value?: number | null, role: PlatformRole = 'finance') =>
      as(role, (scope) => setLimit(scope, { id, name: 'users', value, reason }, proofOf(role)));
    const now = () => inPlace(id, boss, (scope) => limitOf(scope, 'users'));
    await set(77);
    expect(await now()).toBe(77);
    await set(null);
    expect(await now()).toBeNull();
    await set(undefined);
    expect(await now()).toBe(before);
    expect(await inPlace(other.id, other.boss, (scope) => limitOf(scope, 'users'))).toBe(before);
    await expect(set(undefined)).rejects.toThrow('business.already');
    for (const wrong of [-1, 1.5, NaN, 1_000_001]) {
      await expect(set(wrong)).rejects.toThrow('plan.limit_value');
    }
    await expect(set(5, 'support')).rejects.toThrow('access.denied');
  });
});

describe('modules, features and notes of one business', () => {
  it('a module goes off for this business only', async () => {
    const { id, boss } = await newPlace();
    await inBusiness(owner, id, () =>
      owner.query('update "Subscription" set "planId" = $1', [PLAN.basic]),
    );
    const [name] = await inPlace(id, boss, async (scope) => [...(await modulesOn(scope))]);
    await as('technical', (scope) => setModule(scope, { id, module: name!, isOn: false }));
    expect((await inPlace(id, boss, modulesOn)).has(name!)).toBe(false);
    expect(await businessLog(id, 'business.modules')).toHaveLength(1);
    await expect(
      as('finance', (scope) => setModule(scope, { id, module: name!, isOn: true })),
    ).rejects.toThrow('access.denied');
    await expect(
      as('support', (scope) => setModule(scope, { id, module: 'x', isOn: true })),
    ).rejects.toThrow('not_found');
  });

  it('a chosen feature wins over the share, until it is given back', async () => {
    const { id, boss } = await newPlace();
    const isOn = () => inPlace(id, boss, (scope) => flagIsOn(scope, 'test.new'));
    expect(await isOn()).toBe(false);
    const proof = proofOf('technical');
    await as('technical', (scope) =>
      saveFlag(scope, { name: 'test.new', percent: 0, isNew: true }, proof),
    );
    const choose = (value: boolean | null, role: PlatformRole = 'technical') =>
      as(role, (scope) =>
        chooseFlag(scope, { id, flag: 'test.new', isOn: value, reason: 'آزمایش' }, proofOf(role)),
      );
    await choose(true);
    expect(await isOn()).toBe(true);
    await as('technical', (scope) =>
      saveFlag(scope, { name: 'test.new', percent: 100, isNew: false }, proof),
    );
    await choose(false);
    expect(await isOn()).toBe(false);
    await choose(null);
    expect(await isOn()).toBe(true);
    await expect(choose(true, 'support')).rejects.toThrow('access.denied');
  });

  it('a note is only for us: the owner of the business finds no trace of it', async () => {
    const { id } = await newPlace();
    await as('finance', (scope) => addNote(scope, { id, text: ' بدقول \n است ' }));
    const [note] = (await as('support', (scope) => readBusiness(scope, id))).notes;
    expect(note!.text).toBe('بدقول\nاست');
    expect(await businessLog(id, 'business.note')).toEqual([]);
    expect(JSON.stringify(await platformLog(id, 'business.note'))).not.toContain('بدقول');
    await expect(
      as('technical', (scope) => removeNote(scope, { id, noteId: note!.id })),
    ).rejects.toThrow('access.denied');
    const other = await newPlace('دیگری');
    await expect(
      as('support', (scope) => removeNote(scope, { id: other.id, noteId: note!.id })),
    ).rejects.toThrow('not_found');
    await as('support', (scope) => removeNote(scope, { id, noteId: note!.id }));
    expect((await as('support', (scope) => readBusiness(scope, id))).notes).toEqual([]);
    const { rows } = await inBusiness(owner, id, () =>
      owner.query('select "deletedById"::text from "BusinessNote"'),
    );
    expect(rows).toEqual([{ deletedById: staff.support }]);
    await expect(as('support', (scope) => addNote(scope, { id, text: ' ' }))).rejects.toThrow(
      'business.note_text',
    );
  });
});

describe('the account of a person', () => {
  const reason = 'گوشی گم شده';

  it('is found by the whole number only, and closes everywhere', async () => {
    const { id, boss, phone } = await newPlace();
    // A second owner, so that the first one may go.
    await newMember(owner, id, { role: 'owner' });
    const found = await as('support', (scope) => findAccount(scope, `00${phone.slice(1)}`));
    expect(found).toMatchObject({ userId: boss, status: 'active', owns: 1, businesses: 1 });
    await expect(as('support', (scope) => findAccount(scope, '0912'))).rejects.toThrow(
      'account.phone',
    );
    await expect(as('support', (scope) => findAccount(scope, newPhone()))).rejects.toThrow(
      'account.unknown',
    );
    await expect(as('finance', (scope) => findAccount(scope, phone))).rejects.toThrow(
      'access.denied',
    );

    const set = (isOpen: boolean, proof = true) =>
      as('support', (scope) =>
        setAccount(scope, { phone, isOpen, reason }, proof ? proofOf('support') : undefined),
      );
    await expect(set(false, false)).rejects.toThrow('proof.needed');
    await set(false);
    const { rows } = await owner.query(
      'select count(*)::int as n from "Session" where "userId" = $1 and "endedAt" is null',
      [boss],
    );
    expect(rows[0].n).toBe(0);
    await expect(set(false)).rejects.toThrow('account.already');
    await set(true);
    const again = await as('support', (scope) => findAccount(scope, phone));
    expect(again.status).toBe('active');
    expect(again.history.map(({ action }) => action)).toEqual([
      'account.open',
      'account.close',
      'user.create',
    ]);
  });

  it('the last owner of an active business stays', async () => {
    const { phone } = await newPlace();
    await expect(
      as('support', (scope) =>
        setAccount(scope, { phone, isOpen: false, reason }, proofOf('support')),
      ),
    ).rejects.toThrow('staff.last_owner');
  });
});
