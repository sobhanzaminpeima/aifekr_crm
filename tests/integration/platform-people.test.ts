import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { authenticatorCode, newAuthenticatorSecret } from '@/lib/credentials';
import { createPersonSecrets } from '@/lib/crypto/person-secrets';
import { openPlatform, type PlatformScope } from '@/lib/db';
import { EXAMPLE_MASTER_KEY } from '@/lib/env/master-keys';
import { createLogger } from '@/lib/log';
import { createPasskeys } from '@/lib/security/passkeys';
import { decideApproval, withdrawApproval } from '@/lib/platform/approvals';
import { createFirstOwner } from '@/lib/platform/first-owner';
import { createPeople } from '@/lib/platform/people';
import { listApprovals } from '@/lib/platform/people/approvals';
import type { Browser } from '@/lib/platform/people/browser';
import { PEOPLE_LIMITS, type PeopleLimits } from '@/lib/platform/people/limits';
import {
  askForOwner,
  changeStaffRole,
  disableStaff,
  enableStaff,
  getStaff,
  inviteStaff,
  listStaff,
  newSetupLink,
  ownerState,
} from '@/lib/platform/people/staff';
import { platformProofOf } from '@/lib/platform/proof';
import { createStaffSessions, type StaffSession } from '@/lib/platform/session';
import { connect, urls } from '../support/database';
import { TestDevice } from '../support/passkey';
import { emptyPlatform, newStaff } from '../support/platform';
import { newAddress, signInTools, startAt, wrongCode } from '../support/sign-in';

const ORIGIN = 'https://crm.example.com';
const PASSWORD = 'seven green boats at noon';
const AGENT = 'Mozilla/5.0 (Windows NT 10.0) Gecko/20100101 Firefox/140.0';

const platform = openPlatform(urls.platform, 8);
const sessions = createStaffSessions(platform);
const secrets = createPersonSecrets([{ id: 'test', key: EXAMPLE_MASTER_KEY }]);
const lines: string[] = [];
const log = createLogger('debug', { write: (line: string) => void lines.push(line) });
const { hash } = signInTools(undefined as never);
const make = (limits: Partial<PeopleLimits> = {}) =>
  createPeople({
    platform,
    hash,
    secrets,
    passkeys: createPasskeys({ appUrl: ORIGIN, name: 'Test' }),
    log,
    leaked: null,
    limits: { ...PEOPLE_LIMITS, ...limits },
  });
const people = make();

let owner: Client;
beforeAll(async () => {
  startAt(100);
  owner = await connect('owner');
  await owner.query('truncate "PlatformDataKey"');
});
beforeEach(async () => {
  await emptyPlatform(owner);
  await owner.query('truncate "PlatformRateCount"');
});
afterAll(async () => {
  await emptyPlatform(owner);
  await owner?.query('truncate "PlatformDataKey"');
  await platform.close();
  await owner?.end();
});

const browser = (more: Partial<Browser> = {}): Browser => ({
  agent: AGENT,
  address: newAddress(),
  ...more,
});
const as = <T>(staffId: string, fn: (scope: PlatformScope) => Promise<T>) =>
  platform.withPlatform({ type: 'support', id: staffId }, fn);
const opened = async (token: string): Promise<StaffSession> => {
  const staff = await sessions.open(token);
  if (!staff) throw new Error('No session');
  return staff;
};
const isOpen = async (token: string) => (await sessions.open(token)) !== null;
/** What this owner does with a fresh proof. */
const act = <T>(
  staff: StaffSession,
  fn: (scope: PlatformScope, proof: ReturnType<typeof platformProofOf>) => Promise<T>,
) => as(staff.staffId, (scope) => fn(scope, platformProofOf(staff)));
const old = (staff: StaffSession): StaffSession => ({ ...staff, provedNow: false });

/** A code of the app that was not used yet. */
async function codeOf(staffId: string, secret: string) {
  await owner.query(
    'update "PlatformAuthenticator" set "lastUsedStep" = null where "staffId" = $1',
    [staffId],
  );
  return authenticatorCode(secret, new Date());
}
const kindsOf = async (staffId: string) =>
  (
    await owner.query('select "kind" from "PlatformAlert" where "staffId" = $1 order by "id"', [
      staffId,
    ])
  ).rows.map(({ kind }) => kind as string);
const auditOf = async (action: string) =>
  (
    await owner.query('select * from "PlatformAuditLog" where "action" = $1 order by "id"', [
      action,
    ])
  ).rows;

type Person = {
  id: string;
  login: string;
  secret: string;
  codes: string[];
  token: string;
  device: string;
  staff: StaffSession;
};
async function signIn(
  { id, login, secret }: Pick<Person, 'id' | 'login' | 'secret'>,
  with_: Partial<Browser> = {},
) {
  const from = browser(with_);
  const first = await people.signIn.withPassword({ login, password: PASSWORD, browser: from });
  if (first.kind !== 'second') throw new Error(`Not the second step: ${first.kind}`);
  const second = await people.signIn.withSecondCode({
    step: first.step,
    code: await codeOf(id, secret),
    browser: from,
  });
  if (second.kind !== 'signed_in') throw new Error(`Not signed in: ${second.kind}`);
  return { ...second, staff: await opened(second.token) };
}
async function firstOwner(): Promise<Person> {
  const secret = newAuthenticatorSecret();
  const login = 'first.owner';
  const { staffId, codes } = await createFirstOwner(
    { platform, secrets, leaked: null },
    {
      login,
      name: 'First Owner',
      phone: '',
      password: PASSWORD,
      secret,
      code: authenticatorCode(secret, new Date()),
    },
  );
  const who = { id: staffId, login, secret, codes };
  return { ...who, ...(await signIn(who)) };
}
/** Through the link and the setup, as a real colleague. */
async function finishSetup(link: string, id: string, login: string): Promise<Person> {
  expect(await people.setup.setPassword(link, PASSWORD)).toEqual({ kind: 'saved' });
  const view = await people.setup.view(link, 'Test');
  const secret = view!.authenticator!.key;
  const done = await people.setup.withAuthenticator({
    token: link,
    code: authenticatorCode(secret, new Date()),
    browser: browser(),
  });
  if (done.kind !== 'signed_in') throw new Error(`Setup: ${done.kind}`);
  const { token, device, codes } = done;
  return { id, login, secret, codes, token, device, staff: await opened(token) };
}
async function colleague(
  boss: Person,
  login = 'mina',
  role: 'support' | 'finance' | 'technical' = 'support',
): Promise<Person> {
  const { id, token } = await act(boss.staff, (scope, proof) =>
    inviteStaff(scope, { login, name: `Person ${login}`, phone: '', role }, proof),
  );
  return finishSetup(token, id, login);
}
/** Raised to an owner, with the yes of a third person. */
async function secondOwner(boss: Person, decider: Person, login = 'sara') {
  const made = await colleague(boss, login);
  const id = await act(boss.staff, (scope, proof) =>
    askForOwner(scope, { id: made.id, kind: 'role', reason: 'We need two' }, proof),
  );
  await act(decider.staff, (scope, proof) => decideApproval(scope, { id, yes: true }, proof));
  await act(boss.staff, (scope, proof) =>
    changeStaffRole(scope, { id: made.id, role: 'owner' }, proof),
  );
  return { ...made, ...(await signIn(made)) };
}

describe('the sign-in with name, password and a code', () => {
  it('never opens a session after the password alone', async () => {
    const { login } = await firstOwner();
    const before = await owner.query('select from "PlatformSession"');
    const first = await people.signIn.withPassword({
      login,
      password: PASSWORD,
      browser: browser(),
    });
    expect(first.kind).toBe('second');
    expect((await owner.query('select from "PlatformSession"')).rowCount).toBe(before.rowCount);
    expect(await isOpen((first as { step: string }).step)).toBe(false);
  });

  it('answers the same for an unknown name, a wrong password, a closed and an unfinished account', async () => {
    const boss = await firstOwner();
    const closed = await colleague(boss, 'closed');
    await act(boss.staff, (scope, proof) => disableStaff(scope, closed.id, proof));
    await act(boss.staff, (scope, proof) =>
      inviteStaff(scope, { login: 'unset', name: 'Unset', phone: '', role: 'support' }, proof),
    );
    await people.emergency.create(boss.staff, { login: 'red-button', name: 'Emergency' });
    for (const [login, password] of [
      ['nobody.here', PASSWORD],
      ['Not a name!', PASSWORD],
      [boss.login, 'wrong wrong wrong wrong'],
      ['closed', PASSWORD],
      ['unset', PASSWORD],
      ['red-button', PASSWORD],
    ] as const) {
      const result = await people.signIn.withPassword({ login, password, browser: browser() });
      expect(result, login).toEqual({ kind: 'wrong' });
    }
    // Neither the typed name nor the password is in the audit or in the log.
    const text = JSON.stringify(await auditOf('platform_sign_in.wrong_password'));
    expect(text).not.toContain('nobody.here');
    expect(text + lines.join()).not.toContain(PASSWORD);
  });

  it('takes a code of the app once, and then not again', async () => {
    const boss = await firstOwner();
    const code = await codeOf(boss.id, boss.secret);
    const enter = async () => {
      const from = browser();
      const first = await people.signIn.withPassword({
        login: ' First.Owner ',
        password: PASSWORD,
        browser: from,
      });
      const { step } = first as { step: string };
      return { step, result: await people.signIn.withSecondCode({ step, code, browser: from }) };
    };
    const { step, result } = await enter();
    expect(result.kind).toBe('signed_in');
    expect((await enter()).result).toEqual({ kind: 'wrong', left: 4 });
    // A finished step is over, also with a right code.
    const again = await codeOf(boss.id, boss.secret);
    expect(await people.signIn.withSecondCode({ step, code: again, browser: browser() })).toEqual({
      kind: 'expired',
    });
  });

  it('takes each recovery code once and tells the person', async () => {
    const boss = await firstOwner();
    const enter = async (code: string) => {
      const from = browser();
      const first = await people.signIn.withPassword({
        login: boss.login,
        password: PASSWORD,
        browser: from,
      });
      const { step } = first as { step: string };
      return people.signIn.withSecondCode({ step, code, browser: from });
    };
    expect((await enter(boss.codes[0]!)).kind).toBe('signed_in');
    expect((await enter(boss.codes[0]!)).kind).toBe('wrong');
    expect((await enter(boss.codes[1]!)).kind).toBe('signed_in');
    expect(await kindsOf(boss.id)).toContain('recovery_code_used');
  });

  it('ends the second step after five wrong codes', async () => {
    const boss = await firstOwner();
    const first = await people.signIn.withPassword({
      login: boss.login,
      password: PASSWORD,
      browser: browser(),
    });
    const { step } = first as { step: string };
    const right = await codeOf(boss.id, boss.secret);
    const kinds = [];
    for (let i = 1; i <= 5; i++) {
      const code = wrongCode(right, 1000 * i);
      kinds.push((await people.signIn.withSecondCode({ step, code, browser: browser() })).kind);
    }
    expect(kinds).toEqual(['wrong', 'wrong', 'wrong', 'wrong', 'expired']);
    expect(
      (await people.signIn.withSecondCode({ step, code: right, browser: browser() })).kind,
    ).toBe('expired');
    expect((await kindsOf(boss.id)).filter((kind) => kind === 'sign_in_failed')).toHaveLength(1);
  });

  it('tells about a new browser once, and knows it afterwards', async () => {
    const boss = await firstOwner();
    const count = async () =>
      (await kindsOf(boss.id)).filter((kind) => kind === 'new_device').length;
    const before = await count();
    const { device } = await signIn(boss, { device: boss.device });
    expect(await count()).toBe(before);
    await signIn(boss, { device });
    expect(await count()).toBe(before);
    await signIn(boss);
    expect(await count()).toBe(before + 1);
  });

  it('ends the older session of the same browser', async () => {
    const boss = await firstOwner();
    const next = await signIn(boss, { oldToken: boss.token });
    expect(await isOpen(boss.token)).toBe(false);
    expect(await isOpen(next.token)).toBe(true);
  });
});

describe('limits against guessing', () => {
  const guess = (login: string, from: Browser, services = people) =>
    services.signIn.withPassword({ login, password: 'not the right one', browser: from });

  it('stops one place soon, for a known and for an unknown name alike', async () => {
    const boss = await firstOwner();
    for (const login of [boss.login, 'nobody.here']) {
      const from = browser();
      const kinds = [];
      for (let i = 0; i < 5; i++) kinds.push((await guess(login, from)).kind);
      expect(kinds, login).toEqual(['wrong', 'wrong', 'wrong', 'wrong', 'wait']);
    }
  });

  it('does not let a stranger lock out somebody who uses a known browser', async () => {
    const boss = await firstOwner();
    let last;
    for (let i = 0; i < 12; i++) last = await guess(boss.login, browser());
    expect(last).toMatchObject({ kind: 'wait' });
    expect((last as { seconds: number }).seconds).toBeLessThanOrEqual(30 * 60);
    expect(await isOpen((await signIn(boss, { device: boss.device })).token)).toBe(true);
    // The mark is good for its own person only.
    const other = await colleague(boss, 'other');
    expect(await guess(boss.login, browser({ device: other.device }))).toMatchObject({
      kind: 'wait',
    });
  });

  it('counts guesses at the same moment', async () => {
    const boss = await firstOwner();
    const from = browser();
    const kinds = await Promise.all(
      Array.from({ length: 7 }, async () => (await guess(boss.login, from)).kind),
    );
    expect(kinds.filter((kind) => kind === 'wait').length).toBeGreaterThanOrEqual(3);
  });
});

describe('the sign-in with a passkey alone', () => {
  async function withKey() {
    const boss = await firstOwner();
    const device = new TestDevice(ORIGIN);
    const asked = await people.me.askNewPasskey(boss.staff);
    const answer = device.register(asked!.options);
    expect(
      await people.me.addPasskey(boss.staff, { step: asked!.step, answer, name: 'Laptop' }),
    ).toEqual({ kind: 'added' });
    const enter = async (flags?: number) => {
      const start = await people.signIn.askPasskey(newAddress());
      if (start.kind !== 'asked') throw new Error('Not asked');
      device.counter += 1;
      const signed = device.answer(start.options, flags);
      return { start, signed };
    };
    return { boss, device, enter };
  }

  it('opens a session, and one answer works once', async () => {
    const { enter } = await withKey();
    const { start, signed } = await enter();
    const input = { step: start.step, answer: signed, browser: browser() };
    const first = await people.signIn.withPasskey(input);
    expect(first.kind).toBe('signed_in');
    expect(await people.signIn.withPasskey(input)).toEqual({ kind: 'wrong' });
  });

  it('refuses one without PIN, finger or face, of a stranger, and a counter that goes back', async () => {
    const { boss, device, enter } = await withKey();
    const weak = await enter(1);
    expect(
      await people.signIn.withPasskey({
        step: weak.start.step,
        answer: weak.signed,
        browser: browser(),
      }),
    ).toEqual({ kind: 'wrong' });
    const stranger = new TestDevice(ORIGIN);
    stranger.register({ challenge: 'x', user: { id: 'x' } });
    const start = await people.signIn.askPasskey(newAddress());
    if (start.kind !== 'asked') throw new Error('Not asked');
    expect(
      await people.signIn.withPasskey({
        step: start.step,
        answer: stranger.answer(start.options),
        browser: browser(),
      }),
    ).toEqual({ kind: 'wrong' });
    device.counter = 5;
    const good = await enter();
    const enterWith = ({ start: { step }, signed: answer }: typeof good) =>
      people.signIn.withPasskey({ step, answer, browser: browser() });
    expect((await enterWith(good)).kind).toBe('signed_in');
    device.counter = 1;
    expect((await enterWith(await enter())).kind).toBe('wrong');
    expect(await kindsOf(boss.id)).toContain('passkey_suspicious');
  });

  it('refuses the passkey of a closed account', async () => {
    const { boss, enter } = await withKey();
    const other = await colleague(boss, 'other');
    const second = await secondOwner(boss, other);
    await act(second.staff, (scope, proof) => disableStaff(scope, boss.id, proof));
    const { start, signed } = await enter();
    expect(
      await people.signIn.withPasskey({ step: start.step, answer: signed, browser: browser() }),
    ).toEqual({ kind: 'wrong' });
  });
});

describe('the setup link', () => {
  const invite = (boss: Person, login = 'mina') =>
    act(boss.staff, (scope, proof) =>
      inviteStaff(scope, { login, name: 'Mina', phone: '', role: 'support' }, proof),
    );

  it('leads through password and second factor, gives codes once, and then is over', async () => {
    const boss = await firstOwner();
    const { id, token } = await invite(boss);
    expect(await people.setup.view(token, 'Test')).toMatchObject({
      login: 'mina',
      authenticator: null,
    });
    // No second factor without a password.
    expect(await people.setup.askPasskey(token)).toBeNull();
    const code = '123456';
    expect(await people.setup.withAuthenticator({ token, code, browser: browser() })).toEqual({
      kind: 'over',
    });
    expect(await people.setup.setPassword(token, 'short')).toMatchObject({ kind: 'too_short' });
    const mina = await finishSetup(token, id, 'mina');
    expect(mina.codes).toHaveLength(10);
    expect(mina.staff).toMatchObject({ role: 'support', provedNow: true });
    expect(await people.setup.view(token, 'Test')).toBeNull();
    expect(await people.setup.setPassword(token, PASSWORD)).toEqual({ kind: 'over' });
    // The link and the secrets are not in the audit.
    const audit = JSON.stringify((await owner.query('select * from "PlatformAuditLog"')).rows);
    for (const secret of [token, mina.secret, ...mina.codes]) expect(audit).not.toContain(secret);
    const { rows } = await owner.query('select "tokenHash" from "PlatformStep"');
    expect(rows.map((row) => row.tokenHash)).not.toContain(token);
  });

  it('can end with a passkey instead of the app', async () => {
    const boss = await firstOwner();
    const { token } = await invite(boss);
    await people.setup.setPassword(token, PASSWORD);
    const asked = await people.setup.askPasskey(token);
    const answer = new TestDevice(ORIGIN).register(asked!.options);
    const done = await people.setup.withPasskey({
      token,
      step: asked!.step,
      answer,
      name: 'Phone',
      browser: browser(),
    });
    expect(done.kind).toBe('signed_in');
    expect((done as { codes: string[] }).codes).toHaveLength(10);
  });

  it('is one person, also when two finish at the same moment', async () => {
    const boss = await firstOwner();
    const { token } = await invite(boss);
    await people.setup.setPassword(token, PASSWORD);
    const key = (await people.setup.view(token, 'Test'))!.authenticator!.key;
    const code = authenticatorCode(key, new Date());
    const kinds = await Promise.all(
      [0, 1].map(
        async () =>
          (await people.setup.withAuthenticator({ token, code, browser: browser() })).kind,
      ),
    );
    expect(kinds.sort()).toEqual(['over', 'signed_in']);
  });

  it('is over after its time, after a newer one, and for a closed account', async () => {
    const boss = await firstOwner();
    const { id, token } = await invite(boss);
    const newer = await act(boss.staff, (scope, proof) => newSetupLink(scope, id, proof));
    expect(await people.setup.view(token, 'Test')).toBeNull();
    expect(await people.setup.view(newer, 'Test')).not.toBeNull();
    await act(boss.staff, (scope, proof) => disableStaff(scope, id, proof));
    expect(await people.setup.view(newer, 'Test')).toBeNull();
    const late = await invite(boss, 'late');
    await owner.query(`update "PlatformStep" set "expiresAt" = now() where "staffId" = $1`, [
      late.id,
    ]);
    expect(await people.setup.view(late.token, 'Test')).toBeNull();
  });
});

describe('a proof again', () => {
  it('counts for this session after a code, a recovery code or a passkey', async () => {
    const boss = await firstOwner();
    const age = () =>
      owner.query(`update "PlatformSession" set "provedAt" = now() - interval '6 minutes'`);
    await age();
    expect((await opened(boss.token)).provedNow).toBe(false);
    const code = await codeOf(boss.id, boss.secret);
    expect(await people.prove.withCode(boss.staff, wrongCode(code, 5000))).toEqual({
      kind: 'wrong',
    });
    expect((await opened(boss.token)).provedNow).toBe(false);
    expect(await people.prove.withCode(boss.staff, code)).toEqual({ kind: 'proved' });
    expect((await opened(boss.token)).provedNow).toBe(true);
    await age();
    expect(await people.prove.withCode(boss.staff, boss.codes[3]!)).toEqual({ kind: 'proved' });
    expect(await people.prove.withCode(boss.staff, boss.codes[3]!)).toEqual({ kind: 'wrong' });
  });

  it('gives a new token, and a copy of the older one opens nothing', async () => {
    const boss = await firstOwner();
    const next = (await sessions.renew(boss.token))!;
    expect(next).not.toBe(boss.token);
    expect((await opened(next)).sessionId).toBe(boss.staff.sessionId);
    expect(await sessions.open(boss.token)).toBeNull();
    expect(await sessions.renew(boss.token)).toBeNull();
  });

  it('does not take the step of another person and stops after some attempts', async () => {
    const boss = await firstOwner();
    const mina = await colleague(boss);
    const device = new TestDevice(ORIGIN);
    const asked = await people.me.askNewPasskey(mina.staff);
    await people.me.addPasskey(mina.staff, {
      step: asked!.step,
      answer: device.register(asked!.options),
      name: 'Key',
    });
    const mine = await people.prove.askPasskey(mina.staff);
    device.counter = 1;
    const answer = device.answer(mine.options);
    expect(await people.prove.withPasskey(boss.staff, mine.step, answer)).toEqual({
      kind: 'wrong',
    });
    let last;
    for (let i = 0; i < 9; i++) last = await people.prove.withCode(boss.staff, '000000');
    expect(last).toMatchObject({ kind: 'wait' });
  });
});

describe('the own account', () => {
  it('needs a fresh proof for every change of a way to sign in', async () => {
    const boss = await firstOwner();
    const staff = old(boss.staff);
    const { me } = people;
    const id = boss.id;
    for (const change of [
      () => me.setPassword(staff, PASSWORD),
      () => me.newCodes(staff),
      () => me.startAuthenticator(staff),
      async () => me.pendingAuthenticator(staff, 'Test'),
      async () => me.confirmAuthenticator(staff, '123456'),
      () => me.removeAuthenticator(staff),
      () => me.askNewPasskey(staff),
      () => me.addPasskey(staff, { step: 'x', answer: {}, name: 'x' }),
      () => me.removePasskey(staff, id),
      async () => me.endSessions(staff),
    ]) {
      await expect(change()).rejects.toMatchObject({ code: 'proof.needed' });
    }
  });

  it('changes the password, ends the other sessions and what was begun', async () => {
    const boss = await firstOwner();
    const other = await signIn(boss);
    const begun = await people.signIn.withPassword({
      login: boss.login,
      password: PASSWORD,
      browser: browser(),
    });
    const next = 'nine quiet lamps by the river';
    expect(await people.me.setPassword(boss.staff, next)).toEqual({ kind: 'saved' });
    expect(await isOpen(boss.token)).toBe(true);
    expect(await isOpen(other.token)).toBe(false);
    const code = await codeOf(boss.id, boss.secret);
    const { step } = begun as { step: string };
    expect(await people.signIn.withSecondCode({ step, code, browser: browser() })).toEqual({
      kind: 'expired',
    });
    const enter = (password: string) =>
      people.signIn.withPassword({ login: boss.login, password, browser: browser() });
    expect((await enter(PASSWORD)).kind).toBe('wrong');
    expect((await enter(next)).kind).toBe('second');
    expect(await kindsOf(boss.id)).toContain('password_changed');
  });

  it('replaces the app without a time in which there is none', async () => {
    const boss = await firstOwner();
    await people.me.startAuthenticator(boss.staff);
    const pending = await people.me.pendingAuthenticator(boss.staff, 'Test');
    // The older one still opens.
    expect((await signIn(boss)).staff.staffId).toBe(boss.id);
    const wrong = wrongCode(authenticatorCode(pending!.key, new Date()), 7000);
    expect(await people.me.confirmAuthenticator(boss.staff, wrong)).toEqual({ kind: 'wrong' });
    const code = authenticatorCode(pending!.key, new Date());
    expect(await people.me.confirmAuthenticator(boss.staff, code)).toEqual({ kind: 'added' });
    expect((await signIn({ ...boss, secret: pending!.key })).staff.staffId).toBe(boss.id);
    await expect(signIn(boss)).rejects.toThrow('Not signed in: wrong');
  });

  it('never leaves somebody without a second factor', async () => {
    const boss = await firstOwner();
    await expect(people.me.removeAuthenticator(boss.staff)).rejects.toMatchObject({
      code: 'me.last_factor',
    });
    const asked = await people.me.askNewPasskey(boss.staff);
    const answer = new TestDevice(ORIGIN).register(asked!.options);
    await people.me.addPasskey(boss.staff, { step: asked!.step, answer, name: 'Laptop' });
    await people.me.removeAuthenticator(boss.staff);
    const [key] = await people.me.listPasskeys(boss.staff);
    await expect(people.me.removePasskey(boss.staff, key!.id)).rejects.toMatchObject({
      code: 'me.last_factor',
    });
    expect(await kindsOf(boss.id)).toEqual(
      expect.arrayContaining(['factor_added', 'factor_removed']),
    );
  });

  it('does not touch passkeys, sessions and alerts of others', async () => {
    const boss = await firstOwner();
    const mina = await colleague(boss);
    const asked = await people.me.askNewPasskey(boss.staff);
    const answer = new TestDevice(ORIGIN).register(asked!.options);
    await people.me.addPasskey(boss.staff, { step: asked!.step, answer, name: 'Laptop' });
    const [key] = await people.me.listPasskeys(boss.staff);
    const missing = { code: 'not_found' };
    await expect(people.me.renamePasskey(mina.staff, key!.id, 'x')).rejects.toMatchObject(missing);
    await expect(people.me.removePasskey(mina.staff, key!.id)).rejects.toMatchObject(missing);
    await expect(people.me.endSessions(mina.staff, boss.staff.sessionId)).rejects.toMatchObject(
      missing,
    );
    const [alert] = await people.me.listAlerts(boss.staff);
    await people.me.markRead(mina.staff, alert!.id);
    expect((await people.me.listAlerts(boss.staff))[0]!.readAt).toBeNull();
    await people.me.markRead(boss.staff);
    expect((await people.me.overview(boss.staff)).unread).toBe(0);
  });

  it('makes new recovery codes and ends one or all other sessions', async () => {
    const boss = await firstOwner();
    const made = await people.me.newCodes(boss.staff);
    expect(made).toMatchObject({ kind: 'made' });
    expect(await people.prove.withCode(boss.staff, boss.codes[0]!)).toEqual({ kind: 'wrong' });
    const [one, two] = [await signIn(boss), await signIn(boss)];
    await people.me.endSessions(boss.staff, one.staff.sessionId);
    expect(await isOpen(one.token)).toBe(false);
    expect(await isOpen(two.token)).toBe(true);
    expect(await people.me.endSessions(boss.staff)).toBe(1);
    expect(await isOpen(boss.token)).toBe(true);
  });
});

describe('colleagues', () => {
  it('are changed only by an owner with a fresh proof, and never by themselves', async () => {
    const boss = await firstOwner();
    const mina = await colleague(boss);
    const omid = await colleague(boss, 'omid', 'technical');
    const invite = { login: 'puppet', name: 'P', phone: '', role: 'support' } as const;
    type Work = (staff: StaffSession, id: string) => Promise<unknown>;
    const all: Work[] = [
      (staff) => act(staff, (scope, proof) => inviteStaff(scope, invite, proof)),
      (staff, id) =>
        act(staff, (scope, proof) => changeStaffRole(scope, { id, role: 'finance' }, proof)),
      (staff, id) =>
        act(staff, (scope, proof) => changeStaffRole(scope, { id, role: 'owner' }, proof)),
      (staff, id) => act(staff, (scope, proof) => disableStaff(scope, id, proof)),
      (staff, id) => act(staff, (scope, proof) => enableStaff(scope, id, proof)),
      (staff, id) => act(staff, (scope, proof) => newSetupLink(scope, id, proof)),
      (staff, id) =>
        act(staff, (scope, proof) =>
          askForOwner(scope, { id, kind: 'role', reason: 'please' }, proof),
        ),
      (staff) => people.emergency.create(staff, { login: 'red', name: 'E' }),
      (staff) => people.emergency.replaceCodes(staff),
      (staff) => people.emergency.close(staff),
    ];
    for (const work of all) {
      for (const [who, id] of [
        [mina, mina.id],
        [mina, omid.id],
        [omid, omid.id],
        [omid, boss.id],
      ] as const) {
        await expect(work(who.staff, id)).rejects.toMatchObject({ code: 'access.denied' });
      }
      await expect(work(old(boss.staff), mina.id)).rejects.toMatchObject({ code: 'proof.needed' });
    }
    // An owner does not change the own access either.
    for (const work of all.slice(1, 7)) {
      await expect(work(boss.staff, boss.id)).rejects.toMatchObject({ code: 'staff.self' });
    }
    await expect(as(mina.id, (scope) => listStaff(scope))).rejects.toMatchObject({
      code: 'access.denied',
    });
    expect(await as(omid.id, (scope) => listStaff(scope))).toHaveLength(3);
  });

  it('get the same answer for a wrong id and for the emergency account', async () => {
    const boss = await firstOwner();
    await people.emergency.create(boss.staff, { login: 'red', name: 'E' });
    const { rows } = await owner.query(
      'select "id"::text from "PlatformStaff" where "isEmergency"',
    );
    for (const id of [rows[0].id as string, 'x', '00000000-0000-7000-8000-000000000001']) {
      await expect(
        act(boss.staff, (scope, proof) => disableStaff(scope, id, proof)),
      ).rejects.toMatchObject({ code: 'not_found' });
      await expect(as(boss.id, (scope) => getStaff(scope, id))).rejects.toMatchObject({
        code: 'not_found',
      });
    }
  });

  it('do not show a hash, and a name is taken once', async () => {
    const boss = await firstOwner();
    await colleague(boss);
    const list = await as(boss.id, (scope) => listStaff(scope));
    expect(JSON.stringify(list)).not.toMatch(/argon2|passwordHash/);
    expect(list.find(({ login }) => login === 'mina')).toMatchObject({
      isReady: true,
      isMe: false,
    });
    expect(list.every(({ lastSignIn }) => lastSignIn instanceof Date)).toBe(true);
    await expect(colleague(boss)).rejects.toMatchObject({ code: 'staff.login_taken' });
  });

  it('lose every session at once when the account is closed or the role changes', async () => {
    const boss = await firstOwner();
    const mina = await colleague(boss);
    await act(boss.staff, (scope, proof) =>
      changeStaffRole(scope, { id: mina.id, role: 'finance' }, proof),
    );
    expect(await isOpen(mina.token)).toBe(false);
    const again = await signIn(mina);
    expect(again.staff.role).toBe('finance');
    const begun = await people.signIn.withPassword({
      login: 'mina',
      password: PASSWORD,
      browser: browser(),
    });
    await act(boss.staff, (scope, proof) => disableStaff(scope, mina.id, proof));
    expect(await isOpen(again.token)).toBe(false);
    const code = await codeOf(mina.id, mina.secret);
    const { step } = begun as { step: string };
    expect((await people.signIn.withSecondCode({ step, code, browser: browser() })).kind).toBe(
      'expired',
    );
    await act(boss.staff, (scope, proof) => enableStaff(scope, mina.id, proof));
    expect((await signIn(mina)).staff.role).toBe('finance');
  });

  it('get a new link after they lost everything, and nothing older works', async () => {
    const boss = await firstOwner();
    const mina = await colleague(boss);
    const omid = await colleague(boss, 'omid');
    const link = await act(boss.staff, (scope, proof) => newSetupLink(scope, mina.id, proof));
    expect(await isOpen(mina.token)).toBe(false);
    await expect(signIn(mina)).rejects.toThrow('Not the second step: wrong');
    expect(await kindsOf(omid.id)).toContain('staff_changed');
    const back = await finishSetup(link, mina.id, 'mina');
    expect(back.secret).not.toBe(mina.secret);
  });
});

describe('a new owner of the platform', () => {
  it('needs the yes of a second person, for one time and for exactly this', async () => {
    const boss = await firstOwner();
    const mina = await colleague(boss);
    const omid = await colleague(boss, 'omid');
    const raise = (id: string) =>
      act(boss.staff, (scope, proof) => changeStaffRole(scope, { id, role: 'owner' }, proof));
    await expect(raise(mina.id)).rejects.toMatchObject({ code: 'approval.needed' });
    expect(await as(boss.id, (scope) => ownerState(scope, mina.id, 'role'))).toBe('ask');
    const id = await act(boss.staff, (scope, proof) =>
      askForOwner(scope, { id: mina.id, kind: 'role', reason: 'Second owner' }, proof),
    );
    expect(await as(boss.id, (scope) => ownerState(scope, mina.id, 'role'))).toBe('waiting');
    const seen = await as(omid.id, (scope) => listApprovals(scope));
    expect(seen.waiting).toMatchObject([
      { id, target: 'Person mina', details: { kind: 'role' }, reason: 'Second owner' },
    ]);
    await expect(
      act(boss.staff, (scope, proof) => decideApproval(scope, { id, yes: true }, proof)),
    ).rejects.toMatchObject({ code: 'approval.own' });
    await act(omid.staff, (scope, proof) => decideApproval(scope, { id, yes: true }, proof));
    expect(await as(boss.id, (scope) => ownerState(scope, mina.id, 'role'))).toBe('approved');
    await expect(raise(omid.id)).rejects.toMatchObject({ code: 'approval.needed' });
    await raise(mina.id);
    expect((await as(boss.id, (scope) => getStaff(scope, mina.id))).role).toBe('owner');
    const list = await as(boss.id, (scope) => listApprovals(scope));
    expect(list.mine).toEqual([]);
    expect(list.past).toMatchObject([{ id, status: 'used', isMine: true }]);
  });

  it('cannot come from opening a closed owner or from a new link alone', async () => {
    const boss = await firstOwner();
    const omid = await colleague(boss, 'omid');
    const sara = await secondOwner(boss, omid);
    const link = () => act(boss.staff, (scope, proof) => newSetupLink(scope, sara.id, proof));
    await expect(link()).rejects.toMatchObject({ code: 'approval.needed' });
    // Nothing of it stays.
    expect(await isOpen(sara.token)).toBe(true);
    await act(boss.staff, (scope, proof) => disableStaff(scope, sara.id, proof));
    await expect(
      act(boss.staff, (scope, proof) => enableStaff(scope, sara.id, proof)),
    ).rejects.toMatchObject({ code: 'approval.needed' });
  });

  it('can take a wish back', async () => {
    const boss = await firstOwner();
    const mina = await colleague(boss);
    await colleague(boss, 'omid');
    const id = await act(boss.staff, (scope, proof) =>
      askForOwner(scope, { id: mina.id, kind: 'role', reason: 'Second owner' }, proof),
    );
    expect(await as(mina.id, (scope) => withdrawApproval(scope, id))).toBe(false);
    expect(await as(boss.id, (scope) => withdrawApproval(scope, id))).toBe(true);
    expect((await as(mina.id, (scope) => listApprovals(scope))).waiting).toEqual([]);
  });

  it('stays at least one when two owners close each other at the same moment', async () => {
    const boss = await firstOwner();
    const omid = await colleague(boss, 'omid');
    const sara = await secondOwner(boss, omid);
    const results = await Promise.allSettled([
      act(boss.staff, (scope, proof) => disableStaff(scope, sara.id, proof)),
      act(sara.staff, (scope, proof) => disableStaff(scope, boss.id, proof)),
    ]);
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    const { rows } = await owner.query(
      `select from "PlatformStaff" where "role" = 'owner' and "status" = 'active'`,
    );
    expect(rows).toHaveLength(1);
  });
});

describe('the emergency account', () => {
  const enter = (code: string, from = browser()) =>
    people.signIn.withEmergencyCode({ login: 'red-button', code, browser: from });

  it('opens with one of its codes, once, and every owner hears about it', async () => {
    const boss = await firstOwner();
    const made = await people.emergency.create(boss.staff, { login: 'red-button', name: 'E' });
    if (made.kind !== 'made') throw new Error('busy');
    const first = await enter(made.codes[0]!);
    if (first.kind !== 'signed_in') throw new Error(first.kind);
    const staff = await opened(first.token);
    expect(staff).toMatchObject({ isEmergency: true, role: 'owner' });
    expect(await enter(made.codes[0]!)).toEqual({ kind: 'wrong' });
    expect(await kindsOf(boss.id)).toContain('emergency_used');
    const list = await as(boss.id, (scope) => listStaff(scope));
    expect(list.find(({ isEmergency }) => isEmergency)).toMatchObject({
      codesLeft: 9,
      lastSignIn: expect.any(Date),
    });
    // It cannot stay: no password, no factor, no new codes of its own.
    const denied = { code: 'access.denied' };
    await expect(people.me.setPassword(staff, PASSWORD)).rejects.toMatchObject(denied);
    await expect(people.me.newCodes(staff)).rejects.toMatchObject(denied);
    await expect(people.me.askNewPasskey(staff)).rejects.toMatchObject(denied);
    await expect(people.emergency.replaceCodes(staff)).rejects.toMatchObject(denied);
    await expect(people.emergency.close(staff)).rejects.toMatchObject(denied);
    // But it helps the only owner back.
    const link = await act(staff, (scope, proof) => newSetupLink(scope, boss.id, proof));
    expect(await people.setup.view(link, 'Test')).toMatchObject({ login: boss.login });
  });

  it('answers the same for a name that is not one, and only to its codes', async () => {
    const boss = await firstOwner();
    const made = await people.emergency.create(boss.staff, { login: 'red-button', name: 'E' });
    if (made.kind !== 'made') throw new Error('busy');
    const ask = (login: string, code: string) =>
      people.signIn.withEmergencyCode({ login, code, browser: browser() });
    expect(await ask('nobody.here', made.codes[0]!)).toEqual({ kind: 'wrong' });
    // The codes of a normal person do not open that account without the password.
    expect(await ask(boss.login, boss.codes[0]!)).toEqual({ kind: 'wrong' });
    expect(await ask('red-button', boss.codes[0]!)).toEqual({ kind: 'wrong' });
    expect(await ask('red-button', '123456')).toEqual({ kind: 'not_a_code' });
  });

  it('is one, gets new codes, and is closed for good', async () => {
    const boss = await firstOwner();
    const first = await people.emergency.create(boss.staff, { login: 'red-button', name: 'E' });
    await expect(
      people.emergency.create(boss.staff, { login: 'red-two', name: 'E' }),
    ).rejects.toMatchObject({ code: 'emergency.exists' });
    const next = await people.emergency.replaceCodes(boss.staff);
    if (first.kind !== 'made' || next.kind !== 'made') throw new Error('busy');
    expect(await enter(first.codes[0]!)).toEqual({ kind: 'wrong' });
    const inside = await enter(next.codes[0]!);
    expect(inside.kind).toBe('signed_in');
    await people.emergency.close(boss.staff);
    expect(await isOpen((inside as { token: string }).token)).toBe(false);
    expect(await enter(next.codes[1]!)).toEqual({ kind: 'wrong' });
    await expect(
      people.emergency.create(boss.staff, { login: 'red-button', name: 'E' }),
    ).rejects.toMatchObject({ code: 'staff.login_taken' });
    const again = await people.emergency.create(boss.staff, { login: 'red-two', name: 'E' });
    expect(again.kind).toBe('made');
  });
});

it('a support person cannot reach another person through a session of the base', async () => {
  const id = await newStaff(owner, { role: 'support' });
  await expect(
    as(id, ({ tx }) => tx.platformStaff.updateMany({ where: { id }, data: { role: 'owner' } })),
  ).rejects.toThrow();
});
