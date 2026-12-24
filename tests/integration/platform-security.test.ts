import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { writePlatformAudit } from '@/lib/audit';
import { openPlatform, type PlatformScope } from '@/lib/db';
import { alertStaff } from '@/lib/platform/alerts';
import { platformProofOf } from '@/lib/platform/proof';
import { endColleagueSession, securityOverview } from '@/lib/platform/security';
import { searchPlatformAudit, staffInAudit } from '@/lib/platform/security/audit';
import { liveStaffSessions } from '@/lib/platform/session';
import { connect, newBusinesses, urls } from '../support/database';
import { emptyPlatform, newStaff, newStaffSession } from '../support/platform';

const platform = openPlatform(urls.platform, 3);
let owner: Client;
let boss: string;
beforeAll(async () => {
  owner = await connect('owner');
});
beforeEach(async () => {
  await emptyPlatform(owner);
  await owner.query('truncate "PlatformRateCount"');
  boss = await newStaff(owner, { role: 'owner' });
});
afterAll(async () => {
  await emptyPlatform(owner);
  await platform.close();
  await owner.end();
});

const as = <T>(staffId: string, fn: (scope: PlatformScope) => Promise<T>) =>
  platform.withPlatform({ type: 'support', id: staffId }, fn);
const proofFor = (staffId: string) =>
  platformProofOf({
    sessionId: 's',
    staffId,
    name: 'x',
    role: 'owner',
    isEmergency: false,
    provedNow: true,
  });

describe('the page of security', () => {
  it('is for owners and the technical role', async () => {
    for (const role of ['support', 'finance'] as const) {
      const staffId = await newStaff(owner, { role });
      const proof = proofFor(staffId);
      const works: ((scope: PlatformScope) => Promise<unknown>)[] = [
        securityOverview,
        (scope) => searchPlatformAudit(scope),
        staffInAudit,
        (scope) => endColleagueSession(scope, staffId, proof),
      ];
      for (const work of works) {
        await expect(as(staffId, work)).rejects.toThrow('access.denied');
      }
    }
    const technical = await newStaff(owner, { role: 'technical' });
    expect(await as(technical, securityOverview)).toMatchObject({ canEndSessions: false });
  });

  it('shows sign-ins, sessions, alerts, the emergency account and high counters', async () => {
    const [sessionId, colleague] = [await newStaffSession(owner, boss), await newStaff(owner)];
    const emergency = await newStaff(owner, { role: 'owner', isEmergency: true });
    const used = await newStaffSession(owner, emergency);
    const before = (await as(boss, securityOverview)).today;
    await as(boss, async (scope) => {
      for (const action of ['platform_sign_in.success', 'platform_sign_in.wrong_password']) {
        const target = { targetType: 'PlatformStaff', targetId: boss };
        await writePlatformAudit(scope, { action, ...target });
      }
      await alertStaff(scope, [boss, colleague], 'staff_changed', { person: 'نگار' });
      await scope.tx.platformRateCount.createMany({
        data: [
          { key: 'secret-key-1', count: 9, expiresAt: new Date(Date.now() + 60_000) },
          { key: 'secret-key-2', count: 1, expiresAt: new Date(Date.now() + 60_000) },
          { key: 'secret-key-3', count: 9, expiresAt: new Date(Date.now() - 60_000) },
        ],
      });
    });
    const found = await as(boss, securityOverview);
    expect(found.today).toEqual({ good: before.good + 1, bad: before.bad + 1 });
    expect(found.signIns.slice(0, 2).map(({ action }) => action)).toEqual([
      'platform_sign_in.wrong_password',
      'platform_sign_in.success',
    ]);
    expect(found.sessions.map((one) => one.sessionId).sort()).toEqual([sessionId, used].sort());
    // One line for both people.
    const changed = found.alerts.filter(({ kind }) => kind === 'staff_changed');
    expect(changed).toMatchObject([{ data: { person: 'نگار' }, people: ['Test', 'Test'] }]);
    expect(found.emergency).toMatchObject([{ id: used, isLive: true }]);
    expect(found.counters).toEqual([{ count: 9, expiresAt: expect.any(Date) }]);
    expect(JSON.stringify(found)).not.toContain('secret-key');
  });

  it('ends a session only for an owner with a proof', async () => {
    const [technical, colleague] = [
      await newStaff(owner, { role: 'technical' }),
      await newStaff(owner),
    ];
    const sessionId = await newStaffSession(owner, colleague);
    const live = () => as(boss, ({ tx }) => liveStaffSessions(tx, colleague));
    await expect(as(boss, (s) => endColleagueSession(s, sessionId, undefined))).rejects.toThrow(
      'proof.needed',
    );
    await expect(
      as(technical, (s) => endColleagueSession(s, sessionId, proofFor(technical))),
    ).rejects.toThrow('access.denied');
    expect(await live()).toHaveLength(1);
    const end = (id: string) => as(boss, (s) => endColleagueSession(s, id, proofFor(boss)));
    // Two owners press at once: one of them ends it.
    const both = await Promise.allSettled([end(sessionId), end(sessionId)]);
    expect(both.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(await live()).toEqual([]);
    for (const id of ['x', boss, sessionId]) await expect(end(id)).rejects.toThrow('not_found');
  });
});

describe('the search of the platform log', () => {
  it('finds by person, action, business and time, and gives names', async () => {
    const [business, other] = await newBusinesses(owner, 2);
    const helper = await newStaff(owner);
    const write = (staffId: string, action: string, targetId: string) =>
      as(staffId, (scope) =>
        writePlatformAudit(scope, {
          action,
          targetType: 'Business',
          targetId,
          after: { hours: 1 },
        }),
      );
    await write(helper, 'support_access.request', business!);
    await write(helper, 'support_access.request', other!);
    await write(boss, 'support_access.end', business!);
    const find = async (filter: Parameters<typeof searchPlatformAudit>[1]) =>
      (await as(boss, (scope) => searchPlatformAudit(scope, filter))).rows.map(
        ({ actorId, action, targetId }) => [actorId, action, targetId],
      );
    const [end, second, first] = [
      [boss, 'support_access.end', business],
      [helper, 'support_access.request', other],
      [helper, 'support_access.request', business],
    ];
    expect(await find({ businessId: business })).toEqual([end, first]);
    expect(await find({ staffId: helper })).toEqual([second, first]);
    expect(await find({ staffId: helper, businessId: business })).toEqual([first]);
    expect(await find({ action: 'support_access.end', businessId: business })).toEqual([end]);
    expect(await find({ businessId: business, until: new Date(Date.now() - 60_000) })).toEqual([]);
    // Something that is no id finds nothing, instead of everything.
    expect(await find({ businessId: 'x' })).toEqual([]);
    const { names } = await as(boss, (s) => searchPlatformAudit(s, { businessId: business }));
    expect(names.get(helper)).toBe('Test');
    expect(names.get(business!)).toBe('Test 0');
    const people = await as(boss, staffInAudit);
    expect(people.map(({ id }) => id).sort()).toEqual([boss, helper].sort());
  });
});
