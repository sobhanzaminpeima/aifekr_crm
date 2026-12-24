import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { accessOf } from '@/lib/access';
import { createBusiness } from '@/lib/business/create';
import { openPlatform, type Platform, type PlatformRole, type PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { limitOf } from '@/lib/plans/limits';
import {
  listMass,
  massPreview,
  readMass,
  runMass,
  startMass,
  stopMass,
  type NewMass,
} from '@/lib/platform/business/mass';
import { suspendBusiness } from '@/lib/platform/business/status';
import { createPlan } from '@/lib/platform/product/plans';
import { platformProofOf } from '@/lib/platform/proof';
import { connect, newUser, testDatabase, urls } from '../support/database';
import { inBusiness } from '../support/members';
import { emptyPlatform, newStaff, removeTestPlans } from '../support/platform';

const platform = openPlatform(urls.platform, 6);
const db = testDatabase(4);
let owner: Client;
let staff: Record<PlatformRole, string>;
/** A plan that only the businesses of this test have, so that others do not count. */
let planId = '';

let codes = 0;
beforeAll(async () => {
  owner = await connect('owner');
});
beforeEach(async () => {
  await emptyPlatform(owner);
  staff = {
    owner: await newStaff(owner, { role: 'owner' }),
    support: await newStaff(owner, { role: 'support' }),
    finance: await newStaff(owner, { role: 'finance' }),
    technical: await newStaff(owner, { role: 'technical' }),
  };
  planId = await newPlan();
});
afterAll(async () => {
  await emptyPlatform(owner);
  await removeTestPlans(owner);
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
const newPlan = () =>
  as('finance', (scope) =>
    createPlan(
      scope,
      {
        code: `mass_plan_${'abcdefghijklmnopqrstuvwxyz'[codes++]}`,
        nameFa: 'گروهی',
        nameEn: 'Mass',
        position: 950,
        limits: { users: 9 },
        modules: [],
      },
      proofOf('finance'),
    ),
  );

async function newPlaces(count: number) {
  const places: { id: string; boss: string }[] = [];
  for (let i = 0; i < count; i++) {
    const boss = await newUser(owner);
    const { businessId } = await createBusiness(db, {
      userId: boss,
      name: `گروه ${i}`,
      region: 'iran',
      industry: 'clinic',
      branch: 'یک',
    });
    await inBusiness(owner, businessId, () =>
      owner.query('update "Subscription" set "planId" = $1', [planId]),
    );
    places.push({ id: businessId, boss });
  }
  return places;
}
const start = (
  typed: string | number,
  change: NewMass['change'] = { kind: 'business.suspend' },
  { role = 'owner' as PlatformRole, proof = true, more = {} as Partial<NewMass> } = {},
) =>
  as(role, (scope) =>
    startMass(
      scope,
      { filter: { planId }, change, reason: 'پایان قرارداد', typed: String(typed), ...more },
      proof ? proofOf(role) : undefined,
    ),
  );
const codeOf = (error: unknown) => (error instanceof AppError ? error.code : 'unexpected');
const run = (on: Platform = platform, signal = new AbortController().signal) =>
  runMass(on, { signal, codeOf });
const look = (id: string, only?: string) => as('support', (scope) => readMass(scope, { id, only }));
const suspensions = async (id: string) =>
  (
    await owner.query(
      `select count(*)::int as n from "PlatformAuditLog"
       where "targetId" = $1 and "action" = 'business.suspend'`,
      [id],
    )
  ).rows[0].n as number;
const isOpen = async ({ id, boss }: { id: string; boss: string }) =>
  (await db.withTenant({ businessId: id, actor: { type: 'user', id: boss } }, accessOf)) !== null;

/** The database goes away: from the nth business on, nothing is saved any more. */
const diesAt = (nth: number): Platform => {
  let done = 0;
  return {
    ...platform,
    withPlatform: (actor, fn) =>
      platform.withPlatform(actor, async (scope) => {
        const result = await fn(scope);
        if (actor.type === 'support' && ++done >= nth) throw new Error('connection lost');
        return result;
      }),
  };
};

describe('beginning', () => {
  it('shows the number and a sample, and needs exactly this number', async () => {
    const places = await newPlaces(3);
    const preview = await as('owner', (scope) => massPreview(scope, { planId }));
    expect(preview.total).toBe(3);
    expect(preview.sample.map(({ id }) => id)).toEqual(places.map(({ id }) => id).toReversed());
    await expect(start(2)).rejects.toThrow('mass.typed');
    await expect(start('')).rejects.toThrow('mass.typed');
    // Persian digits are the same number.
    const id = await start('۳');
    expect(await look(id)).toMatchObject({ total: 3, status: 'running', counts: { waiting: 3 } });
    // Nothing has happened yet: that is the work of the worker.
    expect(await isOpen(places[0]!)).toBe(true);
  });

  it('is refused without the right, a proof, somebody to do it to, or a known change', async () => {
    await newPlaces(1);
    for (const role of ['support', 'finance', 'technical'] as const) {
      await expect(start(1, undefined, { role })).rejects.toThrow('access.denied');
      await expect(as(role, (scope) => massPreview(scope, { planId }))).rejects.toThrow(
        'access.denied',
      );
    }
    await expect(start(1, undefined, { proof: false })).rejects.toThrow('proof.needed');
    await expect(start(1, undefined, { more: { reason: ' ' } })).rejects.toThrow('business.reason');
    await expect(
      start(0, undefined, { more: { filter: { planId, region: 'international' } } }),
    ).rejects.toThrow('mass.nobody');
    await expect(
      start(1, undefined, { more: { filter: { planId, other: 1 } as never } }),
    ).rejects.toThrow('mass.filter');
    await expect(start(1, { kind: 'business.close' } as never)).rejects.toThrow('mass.change');
    expect((await as('owner', listMass)).rows).toEqual([]);
  });
});

describe('the work', () => {
  it('does each business once, and says what became of each', async () => {
    const places = await newPlaces(4);
    // One is suspended meanwhile by hand, one is closed.
    const id = await start(4);
    await as('support', (scope) =>
      suspendBusiness(scope, { id: places[1]!.id, reason: 'با دست' }, proofOf('support')),
    );
    await inBusiness(owner, places[2]!.id, () =>
      owner.query(`update "Business" set "status" = 'closed'`),
    );
    expect(await run()).toBe(4);
    const page = await look(id);
    expect(page.status).toBe('done');
    expect(page.counts).toEqual({ waiting: 0, done: 2, failed: 1, skipped: 1 });
    expect(page.items.map(({ status, problem }) => [status, problem])).toEqual([
      ['done', null],
      ['skipped', null],
      ['failed', 'business.is_closed'],
      ['done', null],
    ]);
    expect((await look(id, 'failed')).items.map((item) => item.targetId)).toEqual([places[2]!.id]);
    expect(await isOpen(places[0]!)).toBe(false);

    // There is nothing left to do, also not for a second run.
    expect(await run()).toBe(0);
    expect(await suspensions(places[0]!.id)).toBe(1);
  });

  it('changes limits and plans, and gives back nothing of its own by itself', async () => {
    const places = await newPlaces(2);
    await start(2, { kind: 'business.limits', name: 'users', value: 33 });
    await run();
    const limit = (place: { id: string; boss: string }) =>
      db.withTenant({ businessId: place.id, actor: { type: 'user', id: place.boss } }, (scope) =>
        limitOf(scope, 'users'),
      );
    expect(await Promise.all(places.map(limit))).toEqual([33, 33]);
    const target = await newPlan();
    const noPrice = await start(2, { kind: 'business.plan', planId: target, price: 'month' });
    await run();
    expect((await look(noPrice)).items.map(({ problem }) => problem)).toEqual([
      'plan.no_price',
      'plan.no_price',
    ]);
    const id = await start(2, { kind: 'business.plan', planId: target, price: 'none' });
    await run();
    expect((await look(id)).counts.done).toBe(2);
    expect((await as('owner', (scope) => massPreview(scope, { planId: target }))).total).toBe(2);
  });

  it('after a crash it goes on, and no business is done twice', async () => {
    const places = await newPlaces(4);
    const id = await start(4);
    await expect(run(diesAt(3))).rejects.toThrow('connection lost');
    expect((await look(id)).counts).toMatchObject({ done: 2, waiting: 2, failed: 0 });
    // The third one was in work: nothing of it was saved.
    expect(await isOpen(places[2]!)).toBe(true);
    expect(await suspensions(places[2]!.id)).toBe(0);
    await run();
    expect(await look(id)).toMatchObject({ status: 'done', counts: { done: 4 } });
    for (const place of places) expect(await suspensions(place.id)).toBe(1);
  });

  it('two workers at once do not do a business twice', async () => {
    const places = await newPlaces(5);
    const id = await start(5);
    await Promise.all([run(), run(), run()]);
    expect(await look(id)).toMatchObject({ status: 'done', counts: { done: 5, skipped: 0 } });
    for (const place of places) expect(await suspensions(place.id)).toBe(1);
    const { rows } = await owner.query(
      `select count(*)::int as n from "PlatformAuditLog" where "targetId" = $1 and "action" = 'mass.done'`,
      [id],
    );
    expect(rows[0].n).toBe(1);
  });

  it('can be stopped halfway by anybody of us, and does not begin again', async () => {
    const places = await newPlaces(4);
    const id = await start(4);
    const turn = new AbortController();
    let seen = 0;
    const slow: Platform = {
      ...platform,
      withPlatform: async (actor, fn) => {
        const result = await platform.withPlatform(actor, fn);
        if (actor.type === 'support' && ++seen === 2) turn.abort();
        return result;
      },
    };
    expect(await run(slow, turn.signal)).toBe(2);
    await as('technical', (scope) => stopMass(scope, id));
    expect(await run()).toBe(0);
    const page = await look(id);
    expect(page).toMatchObject({ status: 'stopped', counts: { done: 2, waiting: 2 } });
    expect(page.stoppedBy).toBe('Test');
    expect(await isOpen(places[3]!)).toBe(true);
    await expect(as('support', (scope) => stopMass(scope, id))).rejects.toThrow('mass.over');
    await expect(as('support', (scope) => stopMass(scope, 'x'))).rejects.toThrow('not_found');
  });

  it('a stop while a worker runs: what was done and what waits stay whole', async () => {
    const places = await newPlaces(6);
    const id = await start(6);
    await Promise.all([run(), as('support', (scope) => stopMass(scope, id)).catch(() => {})]);
    const { counts, items } = await look(id);
    expect(counts.done + counts.waiting).toBe(6);
    for (const [i, place] of places.entries()) {
      expect(await isOpen(place)).toBe(items[i]!.status === 'waiting');
    }
  });

  it('who loses the right in between does nothing more', async () => {
    const places = await newPlaces(1);
    const second = await newStaff(owner, { role: 'owner' });
    const id = await start(1);
    await platform.withPlatform({ type: 'support', id: second }, ({ tx }) =>
      tx.platformStaff.update({
        where: { id: staff.owner },
        data: { status: 'disabled', disabledAt: new Date() },
      }),
    );
    await run();
    expect(await look(id)).toMatchObject({
      counts: { failed: 1 },
      items: [{ problem: 'access.denied' }],
    });
    expect(await isOpen(places[0]!)).toBe(true);
  });
});
