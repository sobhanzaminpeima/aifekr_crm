import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { authenticatorCode, checkPassword, newAuthenticatorSecret } from '@/lib/credentials';
import { createPersonSecrets } from '@/lib/crypto/person-secrets';
import { openPlatform, type PlatformScope } from '@/lib/db';
import { EXAMPLE_MASTER_KEY } from '@/lib/env/master-keys';
import { staffIdsOf } from '@/lib/platform/alerts';
import {
  askApproval,
  decideApproval,
  useApproval as consumeApproval,
  withdrawApproval,
} from '@/lib/platform/approvals';
import { authorizePlatform, keepingPlatformOwner } from '@/lib/platform/authorize';
import {
  createFirstOwner,
  hasPlatformStaff,
  staffSecretPlace,
  type FirstOwner,
} from '@/lib/platform/first-owner';
import { countPlatform } from '@/lib/platform/limits';
import { platformProofOf, requirePlatformProof } from '@/lib/platform/proof';
import {
  ADMIN_IDLE_SECONDS,
  ADMIN_PROOF_SECONDS,
  createStaffSessions,
  endStaffSessions,
  liveStaffSessions,
  markStaffProved,
  startStaffSession,
} from '@/lib/platform/session';
import { attempt, connect, rolledBack, testDatabase, urls } from '../support/database';
import { actAsStaff, emptyPlatform, newStaff, type StaffInput } from '../support/platform';
import { newPhone, signInTools, startAt } from '../support/sign-in';

const platform = openPlatform(urls.platform, 6);
const sessions = createStaffSessions(platform);
const db = testDatabase(4);
const app = signInTools(db);
let owner: Client;
let raw: Client;
beforeAll(async () => {
  owner = await connect('owner');
  raw = await connect('platform');
  startAt(1000);
});
beforeEach(() => emptyPlatform(owner));
afterAll(async () => {
  await emptyPlatform(owner);
  await owner.query('truncate "PlatformDataKey"');
  for (const one of [platform, db]) await one.close();
  for (const client of [owner, raw]) await client.end();
});

const as = <T>(staffId: string, fn: (scope: PlatformScope) => Promise<T>) =>
  platform.withPlatform({ type: 'support', id: staffId }, fn);
const person = (input: StaffInput = {}) => newStaff(owner, input);
const start = (staffId: string, oldToken?: string) =>
  as(staffId, (scope) =>
    startStaffSession(scope, { staffId, provedWith: 'authenticator', oldToken }),
  );
const proofFor = (staffId: string) =>
  platformProofOf({
    sessionId: 's',
    staffId,
    name: 'x',
    role: 'owner',
    isEmergency: false,
    provedNow: true,
  });
const auditsOf = async (action: string) =>
  (
    await owner.query('select * from "PlatformAuditLog" where "action" = $1 order by "id"', [
      action,
    ])
  ).rows;

describe('the people of the platform', () => {
  const set = (id: string, what: string) =>
    `update "PlatformStaff" set ${what} where "id" = '${id}'`;
  const add = (role: string, more = '') =>
    `insert into "PlatformStaff" ("login", "name", "role"${more && ', "isEmergency"'})
     values ('t-' || right(gen_random_uuid()::text, 12), 'x', '${role}'${more})`;

  it('begin with an owner, and only an active owner adds or changes somebody', async () => {
    await rolledBack(raw, async () => {
      expect(await attempt(raw, add('support'))).toEqual({ code: '42501' });
      expect(await attempt(raw, add('owner', ', true'))).toEqual({ code: '42501' });
      expect(await attempt(raw, add('owner'))).toEqual({ rows: 1 });
    });
    const [boss, helper] = [await person({ role: 'owner' }), await person({ role: 'technical' })];
    await rolledBack(raw, async () => {
      for (const who of ['', helper]) {
        await actAsStaff(raw, who);
        for (const sql of [
          add('owner'),
          add('support'),
          set(helper, `"role" = 'owner'`),
          set(boss, `"status" = 'disabled', "disabledAt" = now()`),
        ]) {
          expect(await attempt(raw, sql), sql).toEqual({ code: '42501' });
        }
      }
      await actAsStaff(raw, boss);
      expect(await attempt(raw, add('support'))).toEqual({ rows: 1 });
      expect(await attempt(raw, set(helper, `"role" = 'owner'`))).toEqual({ rows: 1 });
      expect(await attempt(raw, `delete from "PlatformStaff"`)).toEqual({ code: '42501' });
      expect(await attempt(raw, set(helper, `"isEmergency" = true`))).toEqual({ code: '42501' });
    });
  });

  it('always keep one active owner, and the emergency account does not count', async () => {
    const boss = await person({ role: 'owner' });
    const spare = await person({ role: 'owner', isEmergency: true });
    await rolledBack(raw, async () => {
      await actAsStaff(raw, spare);
      const leave = [
        set(boss, `"role" = 'support'`),
        set(boss, `"status" = 'disabled', "disabledAt" = now()`),
      ];
      for (const sql of leave) expect(await attempt(raw, sql)).toEqual({ code: 'CRM03' });
      // One emergency account, without a password.
      expect(await attempt(raw, add('owner', ', true'))).toEqual({ code: '23505' });
      expect(await attempt(raw, set(spare, `"passwordHash" = 'x'`))).toEqual({ code: '23514' });
      await raw.query(add('owner'));
      for (const sql of leave) expect(await attempt(raw, sql)).toEqual({ rows: 1 });
    });
  });

  it('two owners who close each other at the same moment do not both succeed', async () => {
    const [one, two] = [await person({ role: 'owner' }), await person({ role: 'owner' })];
    const close = (me: string, other: string) =>
      as(me, ({ tx }) =>
        keepingPlatformOwner(() =>
          tx.platformStaff.update({
            where: { id: other },
            data: { status: 'disabled', disabledAt: new Date() },
          }),
        ),
      );
    // Not even the last one alone.
    const boss = await person({ role: 'owner' });
    const alone = as(boss, async ({ tx }) => {
      const off = { status: 'disabled' as const, disabledAt: new Date() };
      await tx.platformStaff.updateMany({ where: { id: { in: [one, two] } }, data: off });
      await keepingPlatformOwner(() => tx.platformStaff.update({ where: { id: boss }, data: off }));
    });
    await expect(alone).rejects.toThrow('platform_staff.last_owner');
    await as(boss, ({ tx }) =>
      tx.platformStaff.update({ where: { id: boss }, data: { role: 'support' } }),
    );
    const results = await Promise.allSettled([close(one, two), close(two, one)]);
    expect(results.map(({ status }) => status).toSorted()).toEqual(['fulfilled', 'rejected']);
  });
});

describe('the first owner', () => {
  const secrets = createPersonSecrets([{ id: 'test', key: EXAMPLE_MASTER_KEY }]);
  const tools = { platform, secrets, leaked: null };
  const PASSWORD = 'چهار کلمه‌ی بی ربط و بلند';
  function input(more: Partial<FirstOwner> = {}): FirstOwner {
    const secret = newAuthenticatorSecret();
    const code = authenticatorCode(secret, new Date());
    return { login: 'Ali.R', name: ' علی ', phone: '', password: PASSWORD, secret, code, ...more };
  }

  it('can sign in with what was typed, and nothing secret is in the log', async () => {
    expect(await hasPlatformStaff(platform)).toBe(false);
    const wanted = input();
    const { staffId, codes } = await createFirstOwner(tools, wanted);
    expect(codes.length).toBeGreaterThanOrEqual(8);
    const row = await as(staffId, ({ tx }) =>
      tx.platformStaff.findUniqueOrThrow({
        where: { id: staffId },
        include: { authenticators: true, recoveryCodes: true },
      }),
    );
    expect(row).toMatchObject({ login: 'ali.r', name: 'علی', role: 'owner', status: 'active' });
    expect((await checkPassword(PASSWORD, row.passwordHash)).kind).toBe('right');
    const [saved] = row.authenticators;
    expect(saved!.secret).not.toContain(wanted.secret);
    const place = staffSecretPlace(saved!.id);
    expect(await as(staffId, (scope) => secrets.decrypt(scope, place, saved!.secret))).toBe(
      wanted.secret,
    );
    expect(row.recoveryCodes).toHaveLength(codes.length);

    const { rows } = await owner.query(
      'select to_jsonb(a)::text as line from "PlatformAuditLog" a',
    );
    const log = rows.map(({ line }) => line).join('\n');
    for (const hidden of [PASSWORD, wanted.secret, row.passwordHash!, ...codes]) {
      expect(log).not.toContain(hidden);
    }
  });

  it('is refused when somebody exists, also for two at the same moment', async () => {
    const results = await Promise.allSettled([
      createFirstOwner(tools, input({ login: 'one' })),
      createFirstOwner(tools, input({ login: 'two' })),
    ]);
    expect(results.map(({ status }) => status).toSorted()).toEqual(['fulfilled', 'rejected']);
    await expect(createFirstOwner(tools, input({ login: 'three' }))).rejects.toThrow(
      'first_owner.exists',
    );
    const { rows } = await owner.query('select from "PlatformStaff"');
    expect(rows).toHaveLength(1);
  });

  it.each([
    [{ login: 'a' }, 'login'],
    [{ login: 'علی رضا' }, 'login'],
    [{ name: '  ' }, 'name'],
    [{ phone: '12' }, 'phone'],
    [{ code: '000000' }, 'code'],
    [{ password: 'short' }, 'password_too_short'],
  ])('needs good answers: %j', async (more, problem) => {
    await expect(createFirstOwner(tools, input(more))).rejects.toThrow(`first_owner.${problem}`);
    expect(await hasPlatformStaff(platform)).toBe(false);
  });
});

describe('a session of /admin', () => {
  const back = (sessionId: string, column: string, seconds: number) =>
    owner.query(
      `update "PlatformSession" set "${column}" = "${column}" - make_interval(secs => $2)
       where "id" = $1`,
      [sessionId, seconds],
    );

  it('opens nothing in /app, and one of /app nothing here', async () => {
    const staffId = await person();
    const { token } = await start(staffId);
    expect(await sessions.open(token)).toMatchObject({ staffId, role: 'support', provedNow: true });
    expect(await app.sessions.open(token)).toBeNull();
    const customer = await app.signIn(newPhone());
    expect(await app.sessions.open(customer.token)).not.toBeNull();
    expect(await sessions.open(customer.token)).toBeNull();
    for (const bad of [undefined, '', 'x', `${token}x`])
      expect(await sessions.open(bad)).toBeNull();
    // Only the hash is saved.
    const { rows } = await owner.query('select to_jsonb(s)::text as line from "PlatformSession" s');
    expect(rows.map(({ line }) => line).join()).not.toContain(token);
  });

  it('is never opened by a code of the phone or a password alone, whatever the program says', async () => {
    const staffId = await person();
    await rolledBack(raw, async () => {
      const add = (means: string, hours = 1) =>
        attempt(
          raw,
          `insert into "PlatformSession" ("staffId", "tokenHash", "provedWith", "expiresAt")
           values ($1, 'x', '${means}', now() + interval '${hours} hours')`,
          [staffId],
        );
      for (const weak of ['phone_code', 'password'])
        expect(await add(weak)).toEqual({ code: '23514' });
      expect(await add('passkey')).toEqual({ rows: 1 });
      expect(await add('passkey', 13)).toEqual({ code: '23514' });
    });
  });

  it('ends after a quiet half hour, at its end, and with the account', async () => {
    const staffId = await person();
    const quiet = await start(staffId);
    await back(quiet.sessionId, 'lastSeenAt', ADMIN_IDLE_SECONDS + 1);
    expect(await sessions.open(quiet.token)).toBeNull();
    const old = await start(staffId);
    await owner.query(`update "PlatformSession" set "expiresAt" = now() where "id" = $1`, [
      old.sessionId,
    ]);
    expect(await sessions.open(old.token)).toBeNull();

    const live = await start(staffId);
    const { rows } = await owner.query(
      `select "id"::text from "PlatformStaff" where "role" = 'owner'`,
    );
    await as(rows[0].id, ({ tx }) =>
      tx.platformStaff.update({
        where: { id: staffId },
        data: { status: 'disabled', disabledAt: new Date() },
      }),
    );
    expect(await sessions.open(live.token)).toBeNull();
    await as(rows[0].id, ({ tx }) =>
      tx.platformStaff.update({
        where: { id: staffId },
        data: { status: 'active', disabledAt: null },
      }),
    );
    // Open again, but the older sessions stay ended.
    expect(await sessions.open(live.token)).toBeNull();
  });

  it('is replaced by a new sign-in in the same browser, and ends by itself and by others', async () => {
    const staffId = await person();
    const first = await start(staffId);
    const second = await start(staffId, first.token);
    expect(await sessions.open(first.token)).toBeNull();
    const third = await start(staffId);
    expect(await as(staffId, ({ tx }) => liveStaffSessions(tx, staffId))).toHaveLength(2);
    const ended = await as(staffId, (scope) =>
      endStaffSessions(scope, staffId, 'sign_out_everywhere', { except: second.sessionId }),
    );
    expect(ended).toBe(1);
    expect(await sessions.open(third.token)).toBeNull();
    await sessions.signOut(second.token);
    expect(await sessions.open(second.token)).toBeNull();
    expect(await auditsOf('platform_session.end')).not.toHaveLength(0);
  });

  it('proves for five minutes only, and only itself', async () => {
    const [staffId, other] = [await person(), await person()];
    const { token, sessionId } = await start(staffId);
    await back(sessionId, 'provedAt', ADMIN_PROOF_SECONDS + 1);
    const staff = (await sessions.open(token))!;
    expect(staff.provedNow).toBe(false);
    expect(platformProofOf(staff)).toBeUndefined();
    expect(() => requirePlatformProof(staff)).toThrow('proof.needed');
    const prove = (who: string) =>
      as(who, (scope) => markStaffProved(scope, { sessionId, staffId: who }, 'passkey'));
    expect(await prove(other)).toBe(false);
    expect(await prove(staffId)).toBe(true);
    expect((await sessions.open(token))!.provedNow).toBe(true);
    await sessions.signOut(token);
    expect(await prove(staffId)).toBe(false);
  });
});

describe('authorizePlatform', () => {
  it('reads the role again from the database, and asks for a proof of the same person', async () => {
    const boss = await person({ role: 'owner' });
    const other = await person({ role: 'owner' });
    const finance = await person({ role: 'finance' });
    const may = (id: string, action: string, proof = proofFor(id)) =>
      as(id, (scope) => authorizePlatform(scope, action, proof));
    await expect(may(boss, 'staff.edit')).resolves.toMatchObject({ staffId: boss, role: 'owner' });
    await expect(as(boss, (scope) => authorizePlatform(scope, 'staff.edit'))).rejects.toThrow(
      'proof.needed',
    );
    await expect(may(boss, 'staff.edit', proofFor(other))).rejects.toThrow('proof.needed');
    await expect(may(finance, 'staff.edit')).rejects.toThrow('access.denied');
    await expect(may(boss, 'nothing')).rejects.toThrow('access.denied');
    await as(boss, ({ tx }) =>
      tx.platformStaff.update({ where: { id: other }, data: { role: 'support' } }),
    );
    await expect(may(other, 'staff.edit')).rejects.toThrow('access.denied');
    await expect(
      platform.withPlatform({ type: 'system', id: 'x' }, (scope) =>
        authorizePlatform(scope, 'business.view'),
      ),
    ).rejects.toThrow('access.denied');
    // A person of /app is nobody here.
    await expect(
      platform.withPlatform({ type: 'user', id: boss }, (scope) =>
        authorizePlatform(scope, 'business.view'),
      ),
    ).rejects.toThrow('access.denied');
  });
});

describe('the second person', () => {
  const WANTED = {
    action: 'business.close' as const,
    targetType: 'Business',
    targetId: 'b1',
    details: { name: 'کافه', count: 2 },
  };
  const ask = (id: string, wanted = WANTED) =>
    as(id, (scope) => askApproval(scope, wanted, 'مشتری خواست', proofFor(id)));
  const decide = (who: string, id: string, yes = true) =>
    as(who, (scope) => decideApproval(scope, { id, yes }, proofFor(who)));
  const use = (id: string, wanted = WANTED) => as(id, (scope) => consumeApproval(scope, wanted));

  it('is not needed while there is nobody else, and the emergency account is nobody', async () => {
    const boss = await person({ role: 'owner' });
    const spare = await person({ role: 'owner', isEmergency: true });
    expect(await use(boss)).toBeNull();
    const id = await ask(boss);
    await expect(decide(spare, id)).rejects.toThrow('access.denied');
    // With the emergency account, the usual owner is the second person.
    await expect(use(spare)).rejects.toThrow('approval.needed');
    await person({ role: 'finance' });
    await expect(use(boss)).rejects.toThrow('approval.needed');
  });

  it('says yes once, to exactly one thing', async () => {
    const [boss, helper] = [await person({ role: 'owner' }), await person()];
    const id = await ask(boss);
    expect(await ask(boss)).toBe(id);
    await expect(use(boss)).rejects.toThrow('approval.needed');
    await expect(decide(boss, id)).rejects.toThrow('approval.own');
    await expect(as(helper, (scope) => decideApproval(scope, { id, yes: true }))).rejects.toThrow(
      'proof.needed',
    );
    await decide(helper, id);
    await expect(decide(helper, id, false)).rejects.toThrow('approval.over');
    for (const other of [
      { ...WANTED, targetId: 'b2' },
      { ...WANTED, details: { name: 'کافه', count: 3 } },
    ]) {
      await expect(use(boss, other)).rejects.toThrow('approval.needed');
    }
    // The order of the details does not matter.
    const turned = { ...WANTED, details: { count: 2, name: 'کافه' } };
    const results = await Promise.allSettled([use(boss, turned), use(boss, turned)]);
    expect(results.map(({ status }) => status).toSorted()).toEqual(['fulfilled', 'rejected']);
    await expect(use(boss)).rejects.toThrow('approval.needed');
    expect(await as(boss, (scope) => staffIdsOf(scope, { except: boss }))).toEqual([helper]);
    const { rows } = await owner.query('select "staffId"::text, "kind" from "PlatformAlert"');
    expect(rows).toEqual([
      { staffId: helper, kind: 'approval_waiting' },
      { staffId: boss, kind: 'approval_decided' },
    ]);
  });

  it('a refused, withdrawn or old yes is worth nothing', async () => {
    const [boss, helper] = [await person({ role: 'owner' }), await person()];
    await decide(helper, await ask(boss), false);
    await expect(use(boss)).rejects.toThrow('approval.needed');
    const second = await ask(boss);
    await decide(helper, second);
    expect(await as(helper, (scope) => withdrawApproval(scope, second))).toBe(false);
    expect(await as(boss, (scope) => withdrawApproval(scope, second))).toBe(true);
    await expect(use(boss)).rejects.toThrow('approval.needed');
    const third = await ask(boss);
    await decide(helper, third);
    await owner.query('alter table "PlatformApproval" disable trigger approval_rules');
    await owner.query(`update "PlatformApproval" set "expiresAt" = now() where "id" = $1`, [third]);
    await owner.query('alter table "PlatformApproval" enable trigger approval_rules');
    await expect(use(boss)).rejects.toThrow('approval.needed');
  });

  it('the database refuses the own yes and any way back, also without the service', async () => {
    const [boss, helper] = [await person({ role: 'owner' }), await person()];
    const id = await ask(boss);
    const to = (status: string) =>
      attempt(raw, `update "PlatformApproval" set "status" = '${status}' where "id" = '${id}'`);
    await rolledBack(raw, async () => {
      for (const [who, status] of [
        [boss, 'approved'],
        [boss, 'used'],
        [helper, 'used'],
        [helper, 'withdrawn'],
        ['', 'approved'],
      ] as const) {
        await actAsStaff(raw, who);
        expect(await to(status), status).toEqual({ code: '42501' });
      }
      await actAsStaff(raw, helper);
      await raw.query(`update "PlatformApproval" set "status" = 'refused' where "id" = '${id}'`);
      expect(await to('approved')).toEqual({ code: '42501' });
      expect(
        await attempt(
          raw,
          `insert into "PlatformApproval" ("action", "targetType", "targetId", "details", "reason",
             "requestedById", "expiresAt")
           values ('business.close', 'x', 'x', '{}', 'test', '${boss}', now() + interval '1 day')`,
        ),
      ).toEqual({ code: '42501' });
    });
  });

  it('needs a reason, and an action that has one', async () => {
    const boss = await person({ role: 'owner' });
    const asking = (wanted: Parameters<typeof askApproval>[1], reason: string) =>
      as(boss, (scope) => askApproval(scope, wanted, reason, proofFor(boss)));
    await expect(asking(WANTED, ' ')).rejects.toThrow('approval.reason');
    await expect(asking(WANTED, 'x'.repeat(501))).rejects.toThrow('approval.reason');
    await expect(asking({ ...WANTED, action: 'plan.edit' }, 'دلیل')).rejects.toThrow(
      'approval.not_needed',
    );
  });
});

it('the limits of /admin count in their own table', async () => {
  const count = () =>
    platform.withPlatform({ type: 'system', id: 'x' }, (scope) =>
      countPlatform(scope, [{ key: 'limit-test', max: 2, seconds: 60 }]),
    );
  expect([await count(), await count()]).toEqual([0, 0]);
  expect(await count()).toBeGreaterThan(50);
  await owner.query(
    `update "PlatformRateCount" set "expiresAt" = now() where "key" = 'limit-test'`,
  );
  expect(await count()).toBe(0);
});

it('the worker removes what is long over, and leaves the rest', async () => {
  const staffId = await person();
  const live = await start(staffId);
  const old = await start(staffId);
  await owner.query(
    `update "PlatformSession" set "createdAt" = now() - interval '92 days',
       "expiresAt" = now() - interval '91 days 23 hours' where "id" = $1`,
    [old.sessionId],
  );
  await owner.query(
    `insert into "PlatformRateCount" ("key", "count", "expiresAt")
     values ('old-test', 1, now() - interval '2 days')`,
  );
  expect(await db.deleteOldPlatformRows(100)).toBeGreaterThan(0);
  const { rows } = await owner.query('select "id"::text from "PlatformSession"');
  expect(rows).toEqual([{ id: live.sessionId }]);
  const { rowCount } = await owner.query(
    `select from "PlatformRateCount" where "key" = 'old-test'`,
  );
  expect(rowCount).toBe(0);
});
