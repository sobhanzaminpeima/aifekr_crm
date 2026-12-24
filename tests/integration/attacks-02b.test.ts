import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { SignInResult } from '@/lib/accounts/finish';
import { LIMITS, type Limits } from '@/lib/accounts/limits';
import { requireProof } from '@/lib/accounts/proof';
import { authenticatorCode } from '@/lib/credentials';
import { createPersonSecrets } from '@/lib/crypto/person-secrets';
import type { Database } from '@/lib/db/database';
import { EXAMPLE_MASTER_KEY } from '@/lib/env/master-keys';
import { createLogger } from '@/lib/log';
import { createSecurity } from '@/lib/security';
import { createPasskeys } from '@/lib/security/passkeys';
import { connect, testDatabase } from '../support/database';
import { newAddress, newPhone, signInTools, startAt, wrongCode } from '../support/sign-in';

// Written by the independent checker of stage 02. Each test says what should be true.

const PASSWORD = 'seven green boats at noon';
let owner: Client;
let db: Database;
let base: ReturnType<typeof signInTools>;
let security: ReturnType<typeof createSecurity>;

const make = (limits: Partial<Limits> = {}) =>
  createSecurity({
    db,
    hash: base.hash,
    secrets: createPersonSecrets([{ id: 'test', key: EXAMPLE_MASTER_KEY }]),
    passkeys: createPasskeys({ appUrl: 'https://crm.example.com', name: 'Test' }),
    log: createLogger('silent'),
    leaked: null,
    limits: { ...LIMITS, ...limits },
  });

beforeAll(async () => {
  startAt(900);
  owner = await connect('owner');
  db = testDatabase(10);
  await owner.query('truncate "PlatformDataKey"');
  base = signInTools(db);
  security = make();
});
afterAll(async () => {
  await db?.close();
  await owner?.end();
});

const signedIn = (result: { kind: string }) => {
  if (result.kind !== 'signed_in') throw new Error(`Not signed in: ${result.kind}`);
  return result as Extract<SignInResult, { kind: 'signed_in' }>;
};
async function newcomer(phone = newPhone()) {
  const { token, userId, device } = signedIn(await base.codes.check(await base.ask(phone)));
  return { phone, token, userId, device, person: (await base.sessions.open(token))! };
}
type Newcomer = Awaited<ReturnType<typeof newcomer>>;
const isOpen = async (token: string) => (await base.sessions.open(token)) !== null;
const kindsOf = async (userId: string) =>
  (await security.alerts.list(userId)).map(({ kind }) => kind);
const withPassword = (phone: string, password: string, tools = security) =>
  tools.signIn.withPassword({ phone, password, address: newAddress(), browser: {} });
const setPassword = ({ person }: Newcomer, password = PASSWORD) =>
  security.account.setPassword(person, requireProof(person), password);

async function addAuthenticator({ person }: Newcomer) {
  const proof = requireProof(person);
  await security.account.startAuthenticator(person, proof);
  const { key } = (await security.account.pendingAuthenticator(person, proof, 'Test'))!;
  const left = 30_000 - (Date.now() % 30_000);
  if (left < 5000) await new Promise((done) => setTimeout(done, left));
  const code = authenticatorCode(key, new Date(Date.now() - 30_000));
  const result = await security.account.confirmAuthenticator(person, proof, code);
  if (result.kind !== 'added') throw new Error(result.kind);
  return { key, codes: result.codes };
}

describe('a stolen session', () => {
  it('without a fresh proof cannot sign out all other browsers one by one', async () => {
    const real = await newcomer();
    const thief = await newcomer(real.phone);
    // More than ten minutes later.
    const person = { ...thief.person, provedNow: false };
    expect(() => requireProof(person)).toThrow('proof.needed');
    for (const { sessionId, isThis } of await security.account.listSessions(person)) {
      if (!isThis) await security.account.endSession(person, sessionId).catch(() => undefined);
    }
    expect(await isOpen(real.token)).toBe(true);
  });

  it('that began with a code by SMS alone does not outlive the first second factor', async () => {
    const real = await newcomer();
    const thief = await newcomer(real.phone);
    await addAuthenticator(real);
    expect(await isOpen(thief.token)).toBe(false);
  });

  it('that began with a code by SMS alone cannot take the second factor away again', async () => {
    const real = await newcomer();
    const thief = await newcomer(real.phone);
    await addAuthenticator(real);
    const now = await base.sessions.open(thief.token);
    if (now?.provedNow) {
      await security.account.removeAuthenticator(now, requireProof(now)).catch(() => undefined);
    }
    expect((await security.account.overview(real.person)).authenticator).toBe(true);
  });
});

describe('what was begun before a change', () => {
  it('the second step after an old password ends with that password', async () => {
    const real = await newcomer();
    await setPassword(real);
    const { key } = await addAuthenticator(real);
    const first = await withPassword(real.phone, PASSWORD);
    if (first.kind !== 'second_factor') throw new Error(first.kind);
    await setPassword(real, 'nine blue trains at dawn');
    const code = authenticatorCode(key, new Date());
    const result = await security.signIn.withSecondCode({ step: first.step, code, browser: {} });
    expect(result.kind).toBe('expired');
  });

  it('a recovery that began with an old recovery code ends with the old codes', async () => {
    const real = await newcomer();
    const { codes } = await addAuthenticator(real);
    const begun = await security.recovery.begin({
      phone: real.phone,
      code: codes[0]!,
      address: newAddress(),
    });
    if (begun.kind !== 'step') throw new Error(begun.kind);
    await security.account.newRecoveryCodes(real.person, requireProof(real.person));
    expect(await security.recovery.personOf(begun.step)).toBeNull();
  });

  it('a browser that was signed out by its person has no own count of codes any more', async () => {
    const real = await newcomer();
    const thief = await newcomer(real.phone);
    await security.account.endOtherSessions(real.person, requireProof(real.person));
    const strict = signInTools(db, { number: { max: 0, seconds: 60 } });
    const asked = { phone: real.phone, address: newAddress(), locale: 'fa' } as const;
    expect((await strict.codes.ask(asked)).kind).toBe('wait');
    expect((await strict.codes.ask({ ...asked, device: thief.device })).kind).toBe('wait');
  });
});

describe('guessing', () => {
  // Decision of 2026-12-23: only a recovery code begins a recovery, no code of the app.
  it('a code of the app begins no recovery, and wrong tries are told to the person', async () => {
    const real = await newcomer();
    const { key, codes } = await addAuthenticator(real);
    const nobody = newPhone();
    const before = (await kindsOf(real.userId)).length;
    const right = authenticatorCode(key, new Date());
    const tries = [
      right,
      ...Array.from({ length: LIMITS.number.max - 1 }, (_, i) => wrongCode(right, 7 + i)),
    ];
    for (const code of tries) {
      const begin = (phone: string) =>
        security.recovery.begin({ phone, code, address: newAddress() });
      const answer = await begin(real.phone);
      expect(answer).toEqual({ kind: 'wrong' });
      // The visitor hears the same as for a number that nobody has.
      expect(await begin(nobody)).toEqual(answer);
    }
    expect((await kindsOf(real.userId)).length).toBeGreaterThan(before);

    const other = await newcomer();
    const { codes: others } = await addAuthenticator(other);
    const begin = (code: string) =>
      security.recovery.begin({ phone: other.phone, code, address: newAddress() });
    expect((await begin(codes[0]!)).kind).toBe('wrong');
    expect((await begin(others[0]!)).kind).toBe('step');
  });

  it('the proof inside a stolen session is told to the person', async () => {
    const real = await newcomer();
    const { key } = await addAuthenticator(real);
    const thief = { ...real.person, provedNow: false };
    const before = (await kindsOf(real.userId)).length;
    for (let i = 0; i < LIMITS.device.max; i++) {
      await security.prove.withCode(thief, wrongCode(authenticatorCode(key, new Date()), 7 + i));
    }
    expect((await kindsOf(real.userId)).length).toBeGreaterThan(before);
  });
});

describe('the time of the answer', () => {
  // More of them measure better: ATTACK_ROUNDS=200. A few keep the usual run short.
  const ROUNDS = Number(process.env.ATTACK_ROUNDS ?? 30);
  const median = (list: number[]) => list.toSorted((a, b) => a - b)[Math.floor(list.length / 2)]!;

  it('does not tell whether a number has an account', { timeout: 600_000 }, async () => {
    const many = { max: 1_000_000, seconds: 60 };
    const open = make({ pair: many, number: many, address: many, device: many, overall: many });
    const full = await newcomer();
    await setPassword(full);
    await addAuthenticator(full);
    const plain = await newcomer();
    const phones = { full: full.phone, plain: plain.phone, nobody: newPhone() };
    const begin = (phone: string, code: string) =>
      open.recovery.begin({ phone, code, address: newAddress() });
    const ways = {
      password: (phone: string) => withPassword(phone, 'not the right words', open),
      recoveryCode: (phone: string) => begin(phone, '1'.repeat(20)),
      appCode: (phone: string) => begin(phone, '000000'),
    };
    const found: string[] = [];
    const apart: number[] = [];
    for (const [way, run] of Object.entries(ways)) {
      const times: Record<string, number[]> = { full: [], plain: [], nobody: [] };
      for (let i = 0; i < ROUNDS; i++) {
        // Another order in each round.
        const names = Object.keys(phones) as (keyof typeof phones)[];
        for (const name of [...names.slice(i % 3), ...names.slice(0, i % 3)]) {
          const start = performance.now();
          expect((await run(phones[name])).kind).toBe('wrong');
          times[name]!.push(performance.now() - start);
        }
      }
      const middle = Object.entries(times).map(
        ([name, list]) => `${name} ${median(list).toFixed(1)}`,
      );
      // Within one round, so that other work of the computer counts for all of them.
      const against = (name: string) =>
        median(times[name]!.map((time, round) => time - times.nobody![round]!));
      const [full1, plain1] = [against('full'), against('plain')];
      found.push(
        `${way}: ${middle.join(', ')} ms; to nobody ${full1.toFixed(1)} and ${plain1.toFixed(1)}`,
      );
      apart.push(Math.abs(full1), Math.abs(plain1));
    }
    console.log(found.join('\n'));
    // Far below what can be seen through the internet with the few attempts of the limits.
    for (const difference of apart) expect(difference).toBeLessThan(10);
  });
});
