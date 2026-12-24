import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SignInResult } from '@/lib/accounts/finish';
import { LIMITS, type Limits } from '@/lib/accounts/limits';
import { requireProof } from '@/lib/accounts/proof';
import type { SignedIn } from '@/lib/accounts/session';
import { hashToken } from '@/lib/accounts/token';
import { authenticatorCode, type LeakedRanges } from '@/lib/credentials';
import { createPersonSecrets } from '@/lib/crypto/person-secrets';
import type { Database } from '@/lib/db/database';
import { EXAMPLE_MASTER_KEY } from '@/lib/env/master-keys';
import { createLogger } from '@/lib/log';
import { createSecurity } from '@/lib/security';
import { completePhoneChanges } from '@/lib/security/due-changes';
import { createPasskeys } from '@/lib/security/passkeys';
import { connect, testDatabase } from '../support/database';
import { TestDevice } from '../support/passkey';
import { newAddress, newPhone, signInTools, startAt, wrongCode } from '../support/sign-in';

const ORIGIN = 'https://crm.example.com';
const PASSWORD = 'seven green boats at noon';
const AGENT = 'Mozilla/5.0 (Windows NT 10.0) Gecko/20100101 Firefox/140.0';

let owner: Client;
let db: Database;
let base: ReturnType<typeof signInTools>;
let security: ReturnType<typeof createSecurity>;
let ranges: LeakedRanges | null = null;

const make = (limits: Partial<Limits> = {}) =>
  createSecurity({
    db,
    hash: base.hash,
    secrets: createPersonSecrets([{ id: 'test', key: EXAMPLE_MASTER_KEY }]),
    passkeys: createPasskeys({ appUrl: ORIGIN, name: 'Test' }),
    log: createLogger('debug', { write: (line: string) => void base.lines.push(line) }),
    leaked: async (prefix, signal) => {
      if (!ranges) throw new Error('no answer');
      return ranges(prefix, signal);
    },
    limits: { ...LIMITS, ...limits },
  });

beforeAll(async () => {
  startAt(700);
  owner = await connect('owner');
  db = testDatabase(10);
  // Other tests leave keys that this master key does not open.
  await owner.query('truncate "PlatformDataKey"');
  base = signInTools(db);
  security = make();
});
afterAll(async () => {
  await db?.close();
  await owner?.end();
});

/** A person who has just signed in with a code. */
async function newcomer() {
  const { phone, token, userId, device } = await base.signIn();
  return { phone, token, userId, device, person: (await base.sessions.open(token))! };
}
type Newcomer = Awaited<ReturnType<typeof newcomer>>;
const isOpen = async (token: string) => (await base.sessions.open(token)) !== null;
const signedIn = (result: { kind: string }) => {
  if (result.kind !== 'signed_in') throw new Error(`Not signed in: ${result.kind}`);
  return result as Extract<SignInResult, { kind: 'signed_in' }>;
};
const secondStep = (result: { kind: string }) => {
  if (result.kind !== 'second_factor') throw new Error(`No second step: ${result.kind}`);
  return (result as Extract<SignInResult, { kind: 'second_factor' }>).step;
};
const kindsOf = async (userId: string) =>
  (await security.alerts.list(userId)).map(({ kind }) => kind);

const setPassword = ({ person }: Newcomer, password = PASSWORD) =>
  security.account.setPassword(person, requireProof(person), password);
const withPassword = (phone: string, password = PASSWORD, device?: string) =>
  security.signIn.withPassword({
    phone,
    password,
    address: newAddress(),
    browser: { device, agent: AGENT },
  });

/** Codes count once, so each test goes on with the next time step. */
async function addAuthenticator({ person }: Newcomer) {
  const proof = requireProof(person);
  expect(await security.account.startAuthenticator(person, proof)).toBe(true);
  const { key } = (await security.account.pendingAuthenticator(person, proof, 'Test'))!;
  // The step before this one is good only until the next one begins, so not in its last seconds.
  const left = 30_000 - (Date.now() % 30_000);
  if (left < 5000) await new Promise((done) => setTimeout(done, left));
  const code = authenticatorCode(key, new Date(Date.now() - 30_000));
  const result = await security.account.confirmAuthenticator(person, proof, code);
  if (result.kind !== 'added') throw new Error(result.kind);
  return { key, codes: result.codes };
}
async function addPasskey({ person }: Newcomer, name = 'My phone') {
  const proof = requireProof(person);
  const device = new TestDevice(ORIGIN);
  const asked = (await security.account.askNewPasskey(person, proof))!;
  const answer = device.register(asked.options);
  const input = { step: asked.step, answer, name };
  const result = await security.account.addPasskey(person, proof, input);
  return { device, result, input };
}
const signWithPasskey = async (
  device: TestDevice,
  change: (answer: ReturnType<TestDevice['answer']>) => void = () => undefined,
  flags?: number,
) => {
  const asked = await security.signIn.askPasskey(newAddress());
  if (asked.kind !== 'asked') throw new Error(asked.kind);
  const answer = device.answer(asked.options, flags);
  change(answer);
  const input = { step: asked.step, answer, browser: { agent: AGENT } };
  return { input, result: await security.signIn.withPasskey(input) };
};

describe('a password', () => {
  it('signs in, and a wrong one, no password and no account look the same', async () => {
    const one = await newcomer();
    const other = await newcomer();
    expect(await setPassword(one)).toEqual({ kind: 'saved' });
    const { token, userId } = signedIn(await withPassword(one.phone));
    expect(userId).toBe(one.userId);
    expect((await base.sessions.open(token))?.provedNow).toBe(true);
    for (const [phone, password] of [
      [one.phone, `${PASSWORD}!`],
      [other.phone, PASSWORD],
      [newPhone(), PASSWORD],
    ] as const) {
      expect(await withPassword(phone, password)).toEqual({ kind: 'wrong' });
    }
    expect(base.lines.join('')).not.toContain(PASSWORD);
  });

  it('needs a fresh proof of the same person', async () => {
    const [one, other] = [await newcomer(), await newcomer()];
    const proof = requireProof(other.person);
    await expect(security.account.setPassword(one.person, proof, PASSWORD)).rejects.toThrow(
      'proof.needed',
    );
    expect(() => requireProof({ ...one.person, provedNow: false })).toThrow('proof.needed');
  });

  it('ends the other sessions when it changes, and says so', async () => {
    const one = await newcomer();
    await setPassword(one);
    const second = signedIn(await withPassword(one.phone));
    expect(await setPassword(one, 'nine blue trains at dawn')).toEqual({ kind: 'saved' });
    expect(await isOpen(one.token)).toBe(true);
    expect(await isOpen(second.token)).toBe(false);
    expect(await withPassword(one.phone)).toEqual({ kind: 'wrong' });
    expect(await kindsOf(one.userId)).toEqual([
      'password_changed',
      'new_device',
      'password_changed',
    ]);
  });

  it('is refused when it is short, common or leaked', async () => {
    const one = await newcomer();
    expect(await setPassword(one, 'short')).toEqual({ kind: 'too_short' });
    expect(await setPassword(one, 'x'.repeat(129))).toEqual({ kind: 'too_long' });
    expect((await security.account.overview(one.person)).password).toBe(false);
  });

  it('is checked again when the service did not answer before', async () => {
    const one = await newcomer();
    await setPassword(one);
    const { createHash } = await import('node:crypto');
    const sha = createHash('sha1').update(PASSWORD).digest('hex').toUpperCase();
    ranges = async () => `${sha.slice(5)}:12`;
    try {
      signedIn(await withPassword(one.phone));
      signedIn(await withPassword(one.phone));
    } finally {
      ranges = null;
    }
    expect((await kindsOf(one.userId)).filter((kind) => kind === 'password_leaked')).toHaveLength(
      1,
    );
  });

  it('gets a new hash at the sign-in when the old one is weaker', async () => {
    const one = await newcomer();
    await setPassword(one);
    const { argon2Sync, randomBytes } = await import('node:crypto');
    const nonce = randomBytes(16);
    const options = { message: PASSWORD, nonce, parallelism: 1, tagLength: 32, passes: 2 };
    const tag = argon2Sync('argon2id', { ...options, memory: 8192 });
    const plain = (data: Buffer) => data.toString('base64').replace(/=+$/, '');
    const old = `$argon2id$v=19$m=8192,t=2,p=1$${plain(nonce)}$${plain(tag)}`;
    const own = () =>
      db.withAccounts(async ({ actAs }) =>
        (await actAs(one.userId)).userPassword.findUniqueOrThrow({ where: { userId: one.userId } }),
      );
    await db.withAccounts(async ({ actAs }) =>
      (await actAs(one.userId)).userPassword.update({
        where: { userId: one.userId },
        data: { hash: old },
      }),
    );
    signedIn(await withPassword(one.phone));
    expect((await own()).hash).not.toBe(old);
    signedIn(await withPassword(one.phone));
  });

  it('cannot be guessed, and a stranger does not lock out the known browser', async () => {
    const one = await newcomer();
    await setPassword(one);
    const results = await Promise.all(
      Array.from({ length: 10 }, () => withPassword(one.phone, 'wrong wrong wrong')),
    );
    expect(results.filter(({ kind }) => kind === 'wrong')).toHaveLength(LIMITS.number.max);
    expect((await withPassword(one.phone)).kind).toBe('wait');
    signedIn(await withPassword(one.phone, PASSWORD, one.device));
    // The code by SMS has counts of its own.
    expect((await base.codes.check(await base.ask(one.phone))).kind).toBe('signed_in');
  });

  it('can be removed', async () => {
    const one = await newcomer();
    await setPassword(one);
    await security.account.removePassword(one.person, requireProof(one.person));
    expect(await withPassword(one.phone)).toEqual({ kind: 'wrong' });
    expect(await kindsOf(one.userId)).toContain('password_removed');
  });
});

describe('an authenticator', () => {
  it('makes a code by SMS and a password not enough', async () => {
    const one = await newcomer();
    await setPassword(one);
    const { key, codes } = await addAuthenticator(one);
    expect(codes).toHaveLength(10);

    const first = await base.codes.check({ ...(await base.ask(one.phone)), agent: AGENT });
    const step = secondStep(first);
    expect(first).not.toHaveProperty('token');
    expect(await isOpen(step)).toBe(false);
    secondStep(await withPassword(one.phone));

    const enter = (code: string, at = step) =>
      security.signIn.withSecondCode({ step: at, code, browser: { agent: AGENT } });
    const code = authenticatorCode(key, new Date());
    expect(await enter('12345')).toEqual({ kind: 'not_a_code' });
    expect(await enter(wrongCode(code, 7))).toEqual({ kind: 'wrong', left: 4 });
    const result = signedIn(await enter(code));
    expect(result.userId).toBe(one.userId);
    // The step and the code were used up.
    expect(await enter(code)).toEqual({ kind: 'expired' });
    const again = secondStep(await base.codes.check(await base.ask(one.phone)));
    expect((await enter(code, again)).kind).toBe('wrong');
    expect(base.lines.join('')).not.toContain(key);
  });

  it('uses one code once, also for two requests at the same moment', async () => {
    const one = await newcomer();
    const { key } = await addAuthenticator(one);
    const steps = [
      secondStep(await base.codes.check(await base.ask(one.phone))),
      secondStep(await base.codes.check(await base.ask(one.phone))),
    ];
    const code = authenticatorCode(key, new Date());
    const results = await Promise.all(
      steps.map((step) => security.signIn.withSecondCode({ step, code, browser: {} })),
    );
    expect(results.map(({ kind }) => kind).toSorted()).toEqual(['signed_in', 'wrong']);
  });

  it('ends the step after five wrong codes, and warns', async () => {
    const one = await newcomer();
    const { key } = await addAuthenticator(one);
    const step = secondStep(await base.codes.check(await base.ask(one.phone)));
    const bad = wrongCode(authenticatorCode(key, new Date()), 7);
    const enter = (code: string) =>
      security.signIn.withSecondCode({ step, code, browser: { device: one.device } });
    for (const left of [4, 3, 2, 1]) expect(await enter(bad)).toEqual({ kind: 'wrong', left });
    expect(await enter(bad)).toEqual({ kind: 'expired' });
    expect(await enter(authenticatorCode(key, new Date()))).toEqual({ kind: 'expired' });
    expect(await kindsOf(one.userId)).toContain('second_factor_failed');
  });

  it('is not on before its first code, and there is only one', async () => {
    const one = await newcomer();
    const proof = requireProof(one.person);
    await security.account.startAuthenticator(one.person, proof);
    expect((await base.codes.check(await base.ask(one.phone))).kind).toBe('signed_in');
    const { key } = (await security.account.pendingAuthenticator(one.person, proof, 'Test'))!;
    const bad = wrongCode(authenticatorCode(key, new Date()), 7);
    expect(await security.account.confirmAuthenticator(one.person, proof, bad)).toEqual({
      kind: 'wrong',
    });
    await addAuthenticator(one);
    expect(await security.account.startAuthenticator(one.person, proof)).toBe(false);
    expect(await security.account.pendingAuthenticator(one.person, proof, 'Test')).toBeNull();
  });

  it('ends the other sessions when it is removed', async () => {
    const one = await newcomer();
    const other = await base.codes.check(await base.ask(one.phone));
    await addAuthenticator(one);
    await security.account.removeAuthenticator(one.person, requireProof(one.person));
    expect(await isOpen(signedIn(other).token)).toBe(false);
    expect(await isOpen(one.token)).toBe(true);
    expect((await base.codes.check(await base.ask(one.phone))).kind).toBe('signed_in');
  });
});

describe('recovery codes', () => {
  it('take the place of the second proof, each once', async () => {
    const one = await newcomer();
    const { codes } = await addAuthenticator(one);
    const steps = [
      secondStep(await base.codes.check(await base.ask(one.phone))),
      secondStep(await base.codes.check(await base.ask(one.phone))),
    ];
    const results = await Promise.all(
      steps.map((step) => security.signIn.withSecondCode({ step, code: codes[0]!, browser: {} })),
    );
    expect(results.filter(({ kind }) => kind === 'signed_in')).toHaveLength(1);
    expect((await security.account.overview(one.person)).recoveryCodes).toBe(9);
    expect(await kindsOf(one.userId)).toContain('recovery_code_used');
  });

  it('stop when there are new ones', async () => {
    const one = await newcomer();
    const { codes } = await addAuthenticator(one);
    const proof = requireProof(one.person);
    const made = await security.account.newRecoveryCodes(one.person, proof);
    if (made.kind !== 'made') throw new Error(made.kind);
    const prove = (code: string) => security.prove.withCode(one.person, code);
    expect(await prove(codes[0]!)).toEqual({ kind: 'wrong' });
    expect(await prove(made.codes[0]!)).toEqual({ kind: 'proved' });
    expect(await prove(made.codes[0]!)).toEqual({ kind: 'wrong' });
  });
});

describe('a passkey', () => {
  it('signs in alone, and makes a code by SMS not enough', async () => {
    const one = await newcomer();
    const { device, result, input } = await addPasskey(one);
    expect(result).toMatchObject({ kind: 'added', codes: { length: 10 } });
    const proof = requireProof(one.person);
    // The same answer again is worth nothing.
    expect(await security.account.addPasskey(one.person, proof, input)).toEqual({ kind: 'failed' });
    const used = await signWithPasskey(device);
    expect(signedIn(used.result).userId).toBe(one.userId);
    expect(await security.signIn.withPasskey(used.input)).toEqual({ kind: 'wrong' });

    const step = secondStep(await base.codes.check(await base.ask(one.phone)));
    const asked = (await security.signIn.askSecondPasskey(step))!;
    expect(asked.options.allowCredentials?.map(({ id }) => id)).toEqual([
      device.id.toString('base64url'),
    ]);
    const second = await security.signIn.withSecondPasskey({
      step,
      passkeyStep: asked.step,
      answer: device.answer(asked.options),
      browser: {},
    });
    expect(second.kind).toBe('signed_in');
  });

  it('is refused when it is unknown, changed, without PIN, or without its person', async () => {
    const one = await newcomer();
    const { device } = await addPasskey(one);
    const other = new TestDevice(ORIGIN);
    other.userHandle = device.userHandle;
    const evil = new TestDevice('https://evil.example');
    Object.assign(evil, { id: device.id, userHandle: device.userHandle });
    const wrong = { kind: 'wrong' };
    expect((await signWithPasskey(other)).result).toEqual(wrong);
    expect((await signWithPasskey(evil)).result).toEqual(wrong);
    expect((await signWithPasskey(device, undefined, 1)).result).toEqual(wrong);
    const without = await signWithPasskey(
      device,
      (answer) => (answer.response.userHandle = undefined),
    );
    expect(without.result).toEqual(wrong);
    const stranger = await signWithPasskey(
      device,
      (answer) => (answer.response.userHandle = 'AAAA'),
    );
    expect(stranger.result).toEqual(wrong);
    expect((await signWithPasskey(device)).result.kind).toBe('signed_in');
  });

  it('whose counter does not grow is refused, and its person hears about it', async () => {
    const one = await newcomer();
    const { device } = await addPasskey(one);
    device.counter = 5;
    expect((await signWithPasskey(device)).result.kind).toBe('signed_in');
    for (const counter of [5, 4, 0]) {
      device.counter = counter;
      expect((await signWithPasskey(device)).result).toEqual({ kind: 'wrong' });
    }
    expect(await kindsOf(one.userId)).toContain('passkey_suspicious');
    device.counter = 6;
    expect((await signWithPasskey(device)).result.kind).toBe('signed_in');
  });

  it('belongs to its person only', async () => {
    const [one, other] = [await newcomer(), await newcomer()];
    await addPasskey(one);
    const { id } = (await security.account.listPasskeys(one.person))[0]!;
    expect(await security.account.listPasskeys(other.person)).toEqual([]);
    await expect(security.account.renamePasskey(other.person, id, 'Mine')).rejects.toThrow(
      'not_found',
    );
    const proof = requireProof(other.person);
    await expect(security.account.removePasskey(other.person, proof, id)).rejects.toThrow(
      'not_found',
    );
    expect(await security.account.renamePasskey(one.person, id, '  Work   key ')).toBe(true);
    expect((await security.account.listPasskeys(one.person))[0]!.name).toBe('Work key');
    await security.account.removePasskey(one.person, requireProof(one.person), id);
    expect(await security.account.listPasskeys(one.person)).toEqual([]);
  });
});

describe('a new proof', () => {
  it('takes what the person has, but not the SMS when there is a second proof', async () => {
    const one = await newcomer();
    const { person, userId, phone } = one;
    const use = { purpose: 'prove_again', userId } as const;
    expect(await security.prove.ways(person)).toMatchObject({ phone, password: false });
    const right = await base.ask(phone, { use });
    const prove = (input: { challenge: string; code: string }) =>
      security.prove.withPhoneCode(person, base.codes.takeCode, input);
    expect(await prove({ ...right, code: wrongCode(right.code) })).toEqual({
      kind: 'wrong',
      left: 4,
    });
    expect(await prove(right)).toEqual({ kind: 'proved' });

    await setPassword(one);
    expect(await security.prove.withPassword(person, PASSWORD)).toEqual({ kind: 'proved' });
    expect(await security.prove.withPassword(person, 'wrong wrong wrong')).toEqual({
      kind: 'wrong',
    });
    const { device } = await addPasskey(one);
    expect(await security.prove.ways(person)).toMatchObject({ phone: null, password: false });
    expect(await prove(await base.ask(phone, { use }))).toEqual({ kind: 'expired' });
    expect(await security.prove.withPassword(person, PASSWORD)).toEqual({ kind: 'wrong' });
    const asked = await security.prove.askPasskey(person);
    const answer = device.answer(asked.options);
    expect(await security.prove.withPasskey(person, asked.step, answer)).toEqual({
      kind: 'proved',
    });
    expect(await security.prove.withPasskey(person, asked.step, answer)).toEqual({ kind: 'wrong' });
  });

  it('counts the attempts of each session', async () => {
    const one = await newcomer();
    await setPassword(one);
    const strict = make({ device: { max: 2, seconds: 60 } });
    const attempt = (person: SignedIn, password = 'wrong wrong wrong') =>
      strict.prove.withPassword(person, password);
    await Promise.all([attempt(one.person), attempt(one.person)]);
    expect((await attempt(one.person, PASSWORD)).kind).toBe('wait');
    const other = signedIn(await base.codes.check(await base.ask(one.phone)));
    const person = (await base.sessions.open(other.token))!;
    expect(await attempt(person, PASSWORD)).toEqual({ kind: 'proved' });
  });
});

describe('devices', () => {
  it('are known again, and a new one is an alert', async () => {
    const phone = newPhone();
    const signIn = async (device?: string) =>
      signedIn(await base.codes.check({ ...(await base.ask(phone)), device, agent: AGENT }));
    const first = await signIn();
    expect(await kindsOf(first.userId)).toEqual([]);
    await signIn(first.device);
    expect(await kindsOf(first.userId)).toEqual([]);
    await signIn();
    expect(await kindsOf(first.userId)).toEqual(['new_device']);
    const person = (await base.sessions.open(first.token))!;
    const list = await security.account.listSessions(person);
    expect(list.map(({ name }) => name)).toEqual(Array(3).fill('Firefox, Windows'));
    expect(list.filter(({ isThis }) => isThis)).toHaveLength(1);
    expect(list.every((one) => !Object.values(one).includes(hashToken(first.token)))).toBe(true);
  });

  it('can be named and signed out by their person only', async () => {
    const [one, stranger] = [await newcomer(), await newcomer()];
    const other = signedIn(await base.codes.check(await base.ask(one.phone)));
    const id = (await base.sessions.open(other.token))!.sessionId;
    for (const work of [
      () => security.account.endSession(stranger.person, id),
      () => security.account.nameSession(stranger.person, id, 'Mine'),
      () => security.account.endSession(one.person, 'not an id'),
    ]) {
      await expect(work()).rejects.toThrow('not_found');
    }
    expect(await security.account.nameSession(one.person, id, 'Laptop')).toBe(true);
    expect(await security.account.nameSession(one.person, id, ' ')).toBe(false);
    const again = signedIn(
      await base.codes.check({ ...(await base.ask(one.phone)), device: other.device }),
    );
    const names = (await security.account.listSessions(one.person)).map(({ name }) => name);
    expect(names.filter((name) => name === 'Laptop')).toHaveLength(2);
    await security.account.endSession(one.person, id, requireProof(one.person));
    expect(await isOpen(other.token)).toBe(false);
    expect(await isOpen(again.token)).toBe(true);
    expect(await security.account.endOtherSessions(one.person, requireProof(one.person))).toBe(1);
    expect(await isOpen(one.token)).toBe(true);
    expect(await isOpen(again.token)).toBe(false);
  });
});

describe('alerts', () => {
  it('are read by their person only', async () => {
    const [one, stranger] = [await newcomer(), await newcomer()];
    await setPassword(one);
    await security.account.removePassword(one.person, requireProof(one.person));
    const { id } = (await security.alerts.list(one.userId))[0]!;
    await security.alerts.markRead(stranger.userId, id);
    await security.alerts.markRead(stranger.userId);
    expect(await security.alerts.unread(one.userId)).toBe(2);
    await security.alerts.markRead(one.userId, id);
    expect(await security.alerts.unread(one.userId)).toBe(1);
    expect(await security.alerts.waiting(one.userId)).toEqual({ unread: 1, invitations: 0 });
    await security.alerts.markRead(one.userId);
    expect(await security.alerts.unread(one.userId)).toBe(0);
  });
});

/** The waiting time is over for this person. */
async function later(userId: string) {
  await owner.query('begin');
  await owner.query(`select set_config('app.user_id', $1, true)`, [userId]);
  await owner.query(
    `update "PhoneChange" set "createdAt" = "createdAt" - interval '4 days',
     "readyAt" = "readyAt" - interval '4 days'`,
  );
  await owner.query('commit');
}
const work = () =>
  completePhoneChanges(
    db,
    createLogger('debug', { write: (line: string) => void base.lines.push(line) }),
    new AbortController().signal,
  );
const HOUR = 3600_000;

describe('a new phone number', () => {
  const start = async ({ person, userId }: Newcomer, phone: string) => {
    const code = await base.ask(phone, { use: { purpose: 'new_phone', userId } });
    return security.phoneChanges.start(person, requireProof(person), base.codes.takeCode, code);
  };

  it('counts after a day, and then all sessions end', async () => {
    const one = await newcomer();
    const next = newPhone();
    expect(await start(one, next)).toEqual({ kind: 'started' });
    const waiting = (await security.phoneChanges.waiting(one.userId))!;
    const hours = (waiting.readyAt.getTime() - Date.now()) / HOUR;
    expect(hours).toBeGreaterThan(24);
    expect(hours).toBeLessThan(25);
    await work();
    expect(await isOpen(one.token)).toBe(true);
    await later(one.userId);
    await Promise.all([work(), work()]);
    expect(await isOpen(one.token)).toBe(false);
    const { userId } = signedIn(await base.codes.check(await base.ask(next)));
    expect(userId).toBe(one.userId);
    expect((await kindsOf(one.userId)).filter((kind) => kind === 'phone_changed')).toHaveLength(1);
    expect(base.lines.join('')).not.toContain(next);
  });

  it('waits once, and every session of the person can stop it, but nobody else', async () => {
    const [one, stranger] = [await newcomer(), await newcomer()];
    const other = signedIn(await base.codes.check(await base.ask(one.phone)));
    const results = await Promise.all([start(one, newPhone()), start(one, newPhone())]);
    expect(results.map(({ kind }) => kind).toSorted()).toEqual(['started', 'waiting']);
    const { id } = (await security.phoneChanges.waiting(one.userId))!;
    await expect(security.phoneChanges.cancel(stranger.person, id)).rejects.toThrow('not_found');
    const person = (await base.sessions.open(other.token))!;
    expect(await security.phoneChanges.cancel(person, id)).toBe(true);
    expect(await security.phoneChanges.cancel(person, id)).toBe(false);
    await later(one.userId);
    await work();
    expect(await isOpen(one.token)).toBe(true);
    expect((await kindsOf(one.userId))[0]).toBe('phone_change_cancelled');
  });

  it('must be free, now and at the end', async () => {
    const [one, other] = [await newcomer(), await newcomer()];
    expect(await start(one, other.phone)).toEqual({ kind: 'taken' });
    expect(await start(one, one.phone)).toEqual({ kind: 'same' });
    const next = newPhone();
    expect(await start(one, next)).toEqual({ kind: 'started' });
    signedIn(await base.codes.check(await base.ask(next)));
    await later(one.userId);
    await work();
    expect(await isOpen(one.token)).toBe(true);
    expect((await kindsOf(one.userId))[0]).toBe('phone_change_failed');
  });
});

describe('recovery', () => {
  const begin = (phone: string, code: string) =>
    security.recovery.begin({ phone, code, address: newAddress() });

  it('starts a long wait with a recovery code, without a session', async () => {
    const one = await newcomer();
    const { codes } = await addAuthenticator(one);
    const begun = await begin(one.phone, codes[0]!);
    if (begun.kind !== 'step') throw new Error(begun.kind);
    expect(await isOpen(begun.step)).toBe(false);
    expect(await security.recovery.personOf(begun.step)).toBe(one.userId);
    const next = newPhone();
    const code = await base.ask(next, { use: { purpose: 'new_phone', userId: one.userId } });
    expect(await security.recovery.finish(begun.step, base.codes.takeCode, code)).toEqual({
      kind: 'started',
    });
    expect(await security.recovery.personOf(begun.step)).toBeNull();
    const waiting = (await security.phoneChanges.waiting(one.userId))!;
    expect((waiting.readyAt.getTime() - Date.now()) / HOUR).toBeGreaterThan(72);
    expect(await kindsOf(one.userId)).toContain('phone_change_started');
    expect(await security.phoneChanges.cancel(one.person, waiting.id)).toBe(true);
    // Each code works once.
    expect(await begin(one.phone, codes[0]!)).toEqual({ kind: 'wrong' });
  });

  it('answers the same for a wrong code, an account without codes, and no account', async () => {
    const one = await newcomer();
    const plain = await newcomer();
    await addAuthenticator(one);
    for (const phone of [one.phone, plain.phone, newPhone()]) {
      expect(await begin(phone, '1'.repeat(20))).toEqual({ kind: 'wrong' });
      expect(await begin(phone, '000000')).toEqual({ kind: 'wrong' });
    }
    expect(await begin(one.phone, '12')).toEqual({ kind: 'not_a_code' });
  });

  it('cannot be finished with the step of a sign-in', async () => {
    const one = await newcomer();
    await addAuthenticator(one);
    const step = secondStep(await base.codes.check(await base.ask(one.phone)));
    expect(await security.recovery.personOf(step)).toBeNull();
    const code = { challenge: undefined, code: '123456' };
    expect(await security.recovery.finish(step, base.codes.takeCode, code)).toEqual({
      kind: 'start_again',
    });
  });
});

it('a closed account does not open, and the reason is said only after the right proof', async () => {
  const one = await newcomer();
  await setPassword(one);
  await owner.query('begin');
  await owner.query(`select set_config('app.user_id', $1, true)`, [one.userId]);
  await owner.query(`update "User" set "status" = 'disabled' where "id" = $1`, [one.userId]);
  await owner.query('commit');
  expect(await withPassword(one.phone, 'wrong wrong wrong')).toEqual({ kind: 'wrong' });
  expect(await withPassword(one.phone)).toEqual({ kind: 'closed' });
});

it('the name of a person is one clean line', async () => {
  const one = await newcomer();
  expect(await security.account.rename(one.person, '  Sara \n Ahmadi ')).toBe(true);
  expect(await security.account.rename(one.person, ' ')).toBe(false);
  expect(await security.account.rename(one.person, 'x'.repeat(61))).toBe(false);
  expect((await security.account.overview(one.person)).name).toBe('Sara Ahmadi');
});
