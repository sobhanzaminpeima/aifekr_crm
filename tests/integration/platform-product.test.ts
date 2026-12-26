import { Redis } from 'ioredis';
import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { announcementsFor, markRead } from '@/lib/announcements';
import { supportContact } from '@/lib/announcements/contact';
import { createBusiness } from '@/lib/business/create';
import { openPlatform, type PlatformRole, type PlatformScope, type Region } from '@/lib/db';
import { money } from '@/lib/money';
import { planOverview } from '@/lib/plans/overview';
import { readBusiness } from '@/lib/platform/business/look';
import { changePlan } from '@/lib/platform/business/plan';
import {
  listAnnouncements,
  publishAnnouncement,
  readAnnouncement,
  saveAnnouncement,
  withdrawAnnouncement,
  type AnnouncementInput,
} from '@/lib/platform/product/announcements';
import { listFlags, saveFlag } from '@/lib/platform/product/flags';
import { readHealth, workerState } from '@/lib/platform/product/health';
import {
  addPrice,
  createPlan,
  listPlans,
  readPlan,
  retirePlan,
  savePlan,
} from '@/lib/platform/product/plans';
import { readSettings, saveContact } from '@/lib/platform/product/settings';
import { platformProofOf } from '@/lib/platform/proof';
import { heartbeatKey, queueCountsKey } from '@/worker/heartbeat';
import { connect, newBusinesses, newUser, testDatabase, urls } from '../support/database';
import { inBusiness, newMember } from '../support/members';
import { emptyPlatform, newStaff, removeTestPlans } from '../support/platform';
import { emptyOutbox, newPrefix, redisUrl, removeKeys } from '../support/worker';

const FREE = '01900000-0000-7000-8000-000000000101';
const platform = openPlatform(urls.platform, 4);
const db = testDatabase(4);
let owner: Client;
let staff: Record<PlatformRole, string>;

beforeAll(async () => {
  owner = await connect('owner');
  // Other test files use independent master keys in the shared test database.
  await owner.query('truncate "PlatformDataKey"');
});
beforeEach(async () => {
  await emptyPlatform(owner);
  await owner.query('delete from "FeatureFlag"');
  await owner.query('truncate "Announcement" cascade');
  await owner.query('delete from "PlatformSetting"');
  staff = {
    owner: await newStaff(owner, { role: 'owner' }),
    support: await newStaff(owner, { role: 'support' }),
    finance: await newStaff(owner, { role: 'finance' }),
    technical: await newStaff(owner, { role: 'technical' }),
  };
});
afterAll(async () => {
  await emptyPlatform(owner);
  await removeTestPlans(owner);
  await owner.query('delete from "PlatformSetting"');
  await owner.query('truncate "Announcement" cascade');
  for (const one of [platform, db]) await one.close();
  await owner.query('truncate "PlatformDataKey"');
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

async function newPlace(region: Region = 'iran') {
  const boss = await newUser(owner);
  const { businessId } = await createBusiness(db, {
    userId: boss,
    name: 'کافه',
    region,
    industry: 'clinic',
    branch: 'یک',
  });
  return { id: businessId, boss };
}
const inPlace = <T>(id: string, userId: string, fn: Parameters<typeof db.withTenant<T>>[1]) =>
  db.withTenant({ businessId: id, actor: { type: 'user', id: userId } }, fn);

let codes = 0;
const newCode = () => `test_plan_${'abcdefghijklmnopqrstuvwxyz'[codes++]}`;
const content = {
  nameFa: 'آزمایشی',
  nameEn: 'Trial plan',
  position: 900,
  limits: { users: 4 },
  modules: ['shop', 'support'],
};
const newPlan = (code = newCode()) =>
  as('finance', (scope) => createPlan(scope, { code, ...content }, proofOf('finance')));

describe('plans', () => {
  it('a new plan has its limits and modules, and a change writes before and after', async () => {
    const id = await newPlan();
    const save = (change: object, role: PlatformRole = 'finance', proof = true) =>
      as(role, (scope) =>
        savePlan(scope, { id, ...content, ...change }, proof ? proofOf(role) : undefined),
      );
    await save({ limits: { users: null }, modules: ['shop', 'loyalty'] });
    const plan = await as('support', (scope) => readPlan(scope, id));
    expect(plan.canEdit).toBe(false);
    expect(plan.limits).toEqual([
      { name: 'users', value: null },
      // Nobody has said how many: none.
      ...['customers', 'credits', 'automations', 'advice', 'api_calls'].map((name) => ({
        name,
        value: 0,
      })),
    ]);
    expect(plan.modules.toSorted()).toEqual(['loyalty', 'shop']);
    const { rows } = await owner.query(
      `select "before", "after" from "PlatformAuditLog" where "targetId" = $1 and "action" = 'plan.save'`,
      [id],
    );
    expect(rows[0].before.modules).toEqual(['shop', 'support']);
    expect(rows[0].after.modules).toEqual(['loyalty', 'shop']);

    await expect(save({}, 'support')).rejects.toThrow('access.denied');
    await expect(save({}, 'finance', false)).rejects.toThrow('proof.needed');
    await expect(save({ nameFa: ' ' })).rejects.toThrow('plan.name_fa');
    await expect(save({ limits: { users: -1 } })).rejects.toThrow('plan.limit_value');
    await expect(save({ modules: ['x'] })).rejects.toThrow('not_found');
  });

  it('two with one technical name cannot be', async () => {
    const code = newCode();
    const results = await Promise.allSettled([newPlan(code), newPlan(code)]);
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    await expect(newPlan('Bad code')).rejects.toThrow('plan.code');
  });

  it('a retired plan stays with who has it, and goes to nobody else', async () => {
    const id = await newPlan();
    const [has, wants] = [await newPlace(), await newPlace()];
    const give = (business: string) =>
      as('finance', (scope) =>
        changePlan(
          scope,
          { id: business, planId: id, price: 'none', reason: 'آزمایش' },
          proofOf('finance'),
        ),
      );
    await give(has.id);
    const retire = (plan: string, isRetired: boolean) =>
      as('finance', (scope) => retirePlan(scope, { id: plan, isRetired }, proofOf('finance')));
    await retire(id, true);
    await expect(give(wants.id)).rejects.toThrow('plan.retired');
    const seen = async ({ id: business, boss }: { id: string; boss: string }) =>
      (await inPlace(business, boss, planOverview)).plans.map((plan) => plan.id);
    expect(await seen(has)).toContain(id);
    expect(await seen(wants)).not.toContain(id);
    await expect(retire(FREE, true)).rejects.toThrow('plan.default_stays');
    await retire(id, false);
    expect(await seen(wants)).toContain(id);
  });
});

describe('prices', () => {
  const rials = (amount: bigint) => money(amount, 'IRR');
  const add = (planId: string, input: object = {}, role: PlatformRole = 'finance', proof = true) =>
    as(role, (scope) =>
      addPrice(
        scope,
        {
          planId,
          region: 'iran',
          period: 'month',
          price: rials(9_007_199_254_740_993_0n),
          from: null,
          ...input,
        },
        proof ? proofOf(role) : undefined,
      ),
    );

  it('uses the database clock on both admin pages when the app clock is behind', async () => {
    const planId = await newPlan();
    await add(planId, { price: rials(125n) });
    vi.setSystemTime(Date.now() - 60_000);
    try {
      const page = await as('support', (scope) => readPlan(scope, planId));
      expect(page.prices).toMatchObject([{ state: 'now', price: rials(125n) }]);
      const list = await as('support', listPlans);
      expect(list.plans.find((plan) => plan.id === planId)?.prices).toMatchObject([
        { price: rials(125n) },
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('are exact whole rials, and an existing customer keeps the agreed one', async () => {
    const planId = await newPlan();
    const { id, boss } = await newPlace();
    await add(planId);
    const change = (price: 'month' | 'keep') =>
      as('finance', (scope) =>
        changePlan(scope, { id, planId, price, reason: 'توافق' }, proofOf('finance')),
      );
    await change('month');
    await add(planId, { price: rials(120n) });
    const later = new Date(Date.now() + 86_400_000);
    await add(planId, { price: rials(130n), from: later });

    const mine = await inPlace(id, boss, planOverview);
    expect(mine.agreed?.price).toEqual(rials(90_071_992_547_409_930n));
    expect(mine.plans.find((plan) => plan.id === planId)?.month).toEqual(rials(120n));
    const page = await as('support', (scope) => readPlan(scope, planId));
    expect(page.prices.map(({ price, state }) => [price.amount, state])).toEqual([
      [130n, 'later'],
      [120n, 'now'],
      [90_071_992_547_409_930n, 'past'],
    ]);
    const list = await as('support', listPlans);
    expect(list.plans.find((plan) => plan.id === planId)?.prices).toMatchObject([
      { price: rials(120n) },
    ]);
    expect(list.plans.find((plan) => plan.id === planId)?.customers).toBe(1);

    // On purpose, and only then, the customer gets the price of now.
    await change('month');
    expect((await inPlace(id, boss, planOverview)).agreed?.price).toEqual(rials(120n));
  });

  it('are refused in the past, twice, in the wrong currency, and without the right', async () => {
    const planId = await newPlan();
    await expect(add(planId, { from: new Date(Date.now() - 1000) })).rejects.toThrow(
      'plan.price_past',
    );
    await expect(add(planId, { price: money(1n, 'USD') })).rejects.toThrow('plan.price_currency');
    await expect(add(planId, { region: 'international' })).rejects.toThrow('plan.price_currency');
    await expect(add(planId, { price: rials(-1n) })).rejects.toThrow('plan.price_currency');
    await expect(add(planId, {}, 'support')).rejects.toThrow('access.denied');
    await expect(add(planId, {}, 'finance', false)).rejects.toThrow('proof.needed');
    await expect(add(crypto.randomUUID())).rejects.toThrow('not_found');
    const from = new Date(Date.now() + 86_400_000);
    const results = await Promise.allSettled([add(planId, { from }), add(planId, { from })]);
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
  });
});

describe('features', () => {
  it('are added once, and only a whole percentage counts', async () => {
    const save = (input: object, role: PlatformRole = 'technical') =>
      as(role, (scope) =>
        saveFlag(scope, { name: 'new.board', percent: 10, isNew: true, ...input }, proofOf(role)),
      );
    await save({});
    await expect(save({})).rejects.toThrow('flag.taken');
    await save({ percent: 25, isNew: false });
    const { rows, canEdit } = await as('support', listFlags);
    expect(canEdit).toBe(false);
    expect(rows).toMatchObject([{ name: 'new.board', percent: 25, on: 0, off: 0, chosen: [] }]);
    for (const percent of [-1, 101, 1.5, NaN]) {
      await expect(save({ percent, isNew: false })).rejects.toThrow('flag.percent');
    }
    await expect(save({ name: 'New Board' })).rejects.toThrow('flag.name');
    await expect(save({ name: 'other', isNew: false })).rejects.toThrow('not_found');
    await expect(save({}, 'support')).rejects.toThrow('access.denied');
    await expect(as('finance', listFlags)).rejects.toThrow('access.denied');
  });
});

describe('announcements', () => {
  const input = (change: Partial<AnnouncementInput> = {}): AnnouncementInput => ({
    kind: 'news',
    titleFa: 'خبر',
    titleEn: 'News',
    textFa: 'متن خبر',
    textEn: 'The text',
    regions: [],
    planIds: [],
    ownersOnly: false,
    toResellers: false,
    startsAt: new Date(Date.now() - 60_000),
    endsAt: null,
    ...change,
  });
  const draft = (change?: Partial<AnnouncementInput>) =>
    as('support', (scope) => saveAnnouncement(scope, null, input(change)));
  const publish = (id: string) =>
    as('support', (scope) => publishAnnouncement(scope, id, proofOf('support')));
  const seenBy = async (id: string, userId: string) =>
    (await inPlace(id, userId, announcementsFor)).map((row) => row.id);

  it('reports the database publication state even when the application clock lags', async () => {
    const id = await draft();
    await publish(id);
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(Date.now() - 300_000);
      const page = await as('finance', (scope) => readAnnouncement(scope, id));
      expect(page.state).toBe('shown');
      const { rows } = await as('technical', listAnnouncements);
      expect(rows.find((row) => row.id === id)?.state).toBe('shown');
    } finally {
      vi.useRealTimers();
    }
  });

  it('reach the audience only after publishing, until read or withdrawn', async () => {
    const [here, abroad] = [await newPlace('iran'), await newPlace('international')];
    const colleague = await newMember(owner, here.id, { role: 'seller' });
    const all = await draft({ regions: ['iran'], planIds: [FREE] });
    expect(await seenBy(here.id, here.boss)).toEqual([]);
    await publish(all);
    expect(await seenBy(here.id, here.boss)).toEqual([all]);
    expect(await seenBy(here.id, colleague)).toEqual([all]);
    expect(await seenBy(abroad.id, abroad.boss)).toEqual([]);

    // Reading is of one person. The other one still sees it.
    await inPlace(here.id, here.boss, (scope) => markRead(scope, all));
    await inPlace(here.id, here.boss, (scope) => markRead(scope, all));
    expect(await seenBy(here.id, here.boss)).toEqual([]);
    expect(await seenBy(here.id, colleague)).toEqual([all]);
    await expect(inPlace(abroad.id, abroad.boss, (scope) => markRead(scope, all))).rejects.toThrow(
      'not_found',
    );
    const page = await as('finance', (scope) => readAnnouncement(scope, all));
    expect(page).toMatchObject({ reads: 1, state: 'shown', canEdit: false });
    expect(page.audience).toBeGreaterThanOrEqual(1);

    await as('support', (scope) => withdrawAnnouncement(scope, all, proofOf('support')));
    expect(await seenBy(here.id, colleague)).toEqual([]);
    await expect(publish(all)).rejects.toThrow('announcement.published');
  });

  it('for owners only, other people of the business do not see or mark them', async () => {
    const { id, boss } = await newPlace();
    const seller = await newMember(owner, id, { role: 'seller' });
    const announcement = await draft({ ownersOnly: true, kind: 'important' });
    await publish(announcement);
    expect(await seenBy(id, boss)).toEqual([announcement]);
    expect(await seenBy(id, seller)).toEqual([]);
    await expect(inPlace(id, seller, (scope) => markRead(scope, announcement))).rejects.toThrow(
      'not_found',
    );
  });

  it('what has not begun or is over is not shown, and the important comes first', async () => {
    const { id, boss } = await newPlace();
    const hour = 3_600_000;
    await publish(await draft({ startsAt: new Date(Date.now() + hour) }));
    const news = await draft();
    const important = await draft({ kind: 'important', startsAt: new Date(Date.now() - hour) });
    await publish(news);
    await publish(important);
    expect(await seenBy(id, boss)).toEqual([important, news]);
    const over = await draft({
      startsAt: new Date(Date.now() - 2 * hour),
      endsAt: new Date(Date.now() - hour),
    });
    await expect(publish(over)).rejects.toThrow('announcement.end');
    const { rows } = await as('technical', listAnnouncements);
    expect(rows.map(({ state }) => state)).toEqual(['draft', 'shown', 'shown', 'planned']);
  });

  it('are refused without the right, a proof, a text, or after publishing', async () => {
    const id = await draft();
    await expect(as('finance', (scope) => saveAnnouncement(scope, null, input()))).rejects.toThrow(
      'access.denied',
    );
    await expect(as('support', (scope) => publishAnnouncement(scope, id))).rejects.toThrow(
      'proof.needed',
    );
    await expect(draft({ titleFa: ' ' })).rejects.toThrow('announcement.titleFa');
    await expect(draft({ textEn: 'x'.repeat(501) })).rejects.toThrow('announcement.textEn');
    await expect(draft({ endsAt: new Date(0) })).rejects.toThrow('announcement.end');
    await expect(draft({ planIds: [crypto.randomUUID()] })).rejects.toThrow('not_found');
    await publish(id);
    await expect(
      as('support', (scope) => saveAnnouncement(scope, id, input({ textFa: 'دیگر' }))),
    ).rejects.toThrow('announcement.published');
  });
});

describe('settings and health', () => {
  it('the contact is saved and every business reads it', async () => {
    const { id, boss } = await newPlace();
    expect(await inPlace(id, boss, supportContact)).toEqual({ phone: null, email: null });
    const save = (typed: { phone: string; email: string }, role: PlatformRole = 'technical') =>
      as(role, (scope) => saveContact(scope, typed, proofOf(role)));
    await save({ phone: '۰۲۱ ۸۸۷۷ ۶۶۵۵', email: '' });
    await save({ phone: '۰۲۱ ۸۸۷۷ ۶۶۵۵', email: 'help@example.com' });
    expect(await inPlace(id, boss, supportContact)).toEqual({
      phone: '+982188776655',
      email: 'help@example.com',
    });
    expect((await as('owner', readSettings)).changed?.by).toBe('Test');
    await expect(save({ phone: '12', email: '' })).rejects.toThrow('setting.phone');
    await expect(save({ phone: '', email: 'x' })).rejects.toThrow('setting.email');
    await expect(save({ phone: '', email: ' ' })).rejects.toThrow('setting.contact_empty');
    await expect(save({ phone: '', email: 'a@example.com' }, 'support')).rejects.toThrow(
      'access.denied',
    );
    await expect(as('finance', readSettings)).rejects.toThrow('access.denied');
  });

  it('health shows states and numbers, but no address and no name of a computer', async () => {
    // The owner connection has forced tenant isolation too. A bare SELECT sees
    // no events, even if earlier test files left pending work. Check both an
    // empty queue and an exact cross-business aggregate with known fixtures.
    await emptyOutbox(owner);
    const page = await as('technical', readHealth);
    expect(page.services).toEqual({ database: 'ok', redis: 'ok', storage: 'ok' });
    // The same numbers as the table itself has.
    const { rows } = await owner.query(
      `select count(*) as total, min("nextAttemptAt") as oldest from "OutboxEvent"
       where "status" in ('pending', 'processing')`,
    );
    expect(page.waitingEvents).toEqual({ total: Number(rows[0].total), oldest: rows[0].oldest });
    expect(page.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(JSON.stringify(page)).not.toMatch(/127\.0\.0\.1|localhost|:\/\//);
    await expect(as('finance', readHealth)).rejects.toThrow('access.denied');
    const businesses = await newBusinesses(owner, 2);
    const expected: Date[] = [];
    try {
      for (const [index, id] of businesses.entries()) {
        await inBusiness(owner, id, async () => {
          const { rows } = await owner.query<{ nextAttemptAt: Date; status: string }>(
            `
          insert into "OutboxEvent" ("businessId",topic,payload,"idempotencyKey",status,"nextAttemptAt")
          values ($1,'test','{}','waiting',$2,now() - $3::interval),
                 ($1,'test','{}','finished','done',now()-interval '1 day'),
                 ($1,'test','{}','failed','dead',now()-interval '1 day')
          returning status,"nextAttemptAt"`,
            [id, index === 0 ? 'pending' : 'processing', index === 0 ? '1 minute' : '2 minutes'],
          );
          expected.push(
            ...rows
              .filter((r) => r.status === 'pending' || r.status === 'processing')
              .map((r) => r.nextAttemptAt),
          );
        });
      }
      expect(expected).toHaveLength(2);
      const loaded = await as('technical', readHealth);
      expect(loaded.waitingEvents).toEqual({
        total: 2,
        oldest: new Date(Math.min(...expected.map((d) => d.getTime()))),
      });
      expect(JSON.stringify(loaded)).not.toContain(businesses[0]);
      expect(JSON.stringify(loaded)).not.toContain(businesses[1]);
    } finally {
      await emptyOutbox(owner);
    }
  });

  it('reads the sign of life and the queues of the workers', async () => {
    const prefix = newPrefix();
    const redis = new Redis(redisUrl);
    try {
      expect(await workerState(redisUrl, prefix)).toEqual({
        workers: 0,
        lastSeenAt: null,
        queues: null,
      });
      const at = '2026-12-24T08:00:00.000Z';
      await redis.set(heartbeatKey(prefix, 'secret-host'), at, 'EX', 20);
      const queues = [{ name: 'maintenance', waiting: 1, active: 2, delayed: 3, failed: 4 }];
      await redis.set(queueCountsKey(prefix), JSON.stringify(queues), 'EX', 20);
      const state = await workerState(redisUrl, prefix);
      expect(state).toEqual({ workers: 1, lastSeenAt: new Date(at), queues });
      expect(JSON.stringify(state)).not.toContain('secret-host');
    } finally {
      redis.disconnect();
      await removeKeys(prefix);
    }
    const nobody = Object.assign(new URL(redisUrl), { port: '1' }).href;
    expect(await workerState(nobody, prefix)).toBeNull();
  });
});

it('a customer of a new business has no subscription problem on the page', async () => {
  const { id } = await newPlace('international');
  const page = await as('owner', (scope) => readBusiness(scope, id));
  expect(page.subscription?.planId).toBe(FREE);
});

import { readSms, configureSms, localSms } from '@/lib/sms/settings';
import { newToken } from '@/lib/accounts/token';
it('protects gateway settings with fresh proof, encrypts credentials and routes around a local outage', async () => {
  const key = newToken();
  const input = {
    provider: 'smsir',
    line: '10001',
    template: 'otp',
    priority: '1',
    price: '500',
    credit: '50000',
    limit: '10',
    type: 'login',
    mode: 'outage',
    key,
    revision: '',
  };
  await expect(as('support', readSms)).rejects.toThrow('access.denied');
  await expect(as('owner', (s) => configureSms(s, input))).rejects.toThrow();
  await as('owner', (s) => configureSms(s, input, proofOf('owner')));
  await expect(as('owner', (s) => configureSms(s, input, proofOf('owner')))).rejects.toThrow(
    'sms.stale',
  );
  await as('technical', (s) =>
    configureSms(
      s,
      { ...input, provider: 'onesms', mode: 'approved', priority: '2' },
      proofOf('technical'),
    ),
  );
  const settings = await as('owner', readSms);
  expect(settings).toHaveLength(2);
  expect(settings[0]).not.toHaveProperty('box');
  const rows = await owner.query(`select value from "PlatformSetting" where name like 'sms.%'`);
  const audit = await owner.query(`select * from "PlatformAuditLog" where "targetId" like 'sms.%'`);
  expect(JSON.stringify([settings, rows.rows, audit.rows])).not.toContain(key);
  const log: string[] = [];
  const send = vi.fn(async () => {});
  const router = localSms(db, { send }, (r) => log.push(r.provider + ':' + r.state));
  await router.send({ kind: 'sign_in_code', to: '+989121234567', code: '123456', locale: 'fa' });
  expect(log).toEqual(['smsir:rejected', 'onesms:accepted']);
  expect(send).toHaveBeenCalledTimes(1);
});

import { publish, releases } from '@/lib/agents/publish';
import { controls, propose, decide, execute } from '@/lib/agents/actions';
import { createContact } from '@/lib/crm/contacts';
it('rolls back a model without reviving old approvals or disclosing provider keys', async () => {
  const { id, boss } = await newPlace();
  const input = {
    target: 'recorder',
    op: 'save',
    revision: '',
    version: 'v2',
    provider: 'compatible',
    region: 'international',
    model: 'example',
    source: 'synthetic',
    price: '1',
    budget: '500',
    percent: '100',
    key: newToken(),
    state: 'on',
    ceiling: 'approve',
  };
  const save = (v: unknown) => as('owner', (s) => publish(s, v, proofOf('owner')));
  await expect(as('owner', (s) => publish(s, input))).rejects.toThrow();
  await expect(save({ ...input, region: 'iran' })).rejects.toThrow();
  const request = await inPlace(id, boss, async (s) => {
    const branch = await s.tx.branch.findFirstOrThrow();
    const c = await createContact(s, { name: 'A', branchId: branch.id });
    const row = await propose(s, {
      agent: 'recorder',
      eventKey: newToken(),
      reason: 'R',
      source: 'S',
      payload: {
        tool: 'task',
        contactId: c.id,
        title: 'T',
        dueAt: new Date(Date.now() + 86400000).toISOString(),
      },
    });
    return decide(s, row.id, row.digest, true);
  });
  await save(input);
  await expect(save(input)).rejects.toThrow();
  const read = () => inPlace(id, boss, (s) => controls(s, 'recorder'));
  expect(await read()).toMatchObject({ route: { model: 'rules-v1' } });
  const rows = await as('owner', releases);
  expect(JSON.stringify(rows)).not.toContain(input.key);
  const release = rows.find((v) => v.target === 'recorder')!;
  expect(release.hasKey).toBe(true);
  expect(release.report?.blocked).toBe(10);
  await save({ ...input, provider: 'local', price: '0', key: '', revision: release.revision });
  expect(await read()).toMatchObject({ route: { model: 'example' }, budget: 500 });
  const active = (await as('owner', releases)).find((v) => v.target === 'recorder')!;
  expect(active.report?.passed).toBe(10);
  await save({ op: 'rollback', target: input.target, revision: active.revision });
  expect(await read()).toMatchObject({ route: { model: 'rules-v1' } });
  expect((await inPlace(id, boss, (s) => execute(s, request.id, request.digest))).state).toBe(
    'superseded',
  );
});
