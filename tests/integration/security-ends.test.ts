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
import { connect, newBusinesses, testDatabase } from '../support/database';
import { newMember } from '../support/members';
import { TestDevice } from '../support/passkey';
import { newAddress, newPhone, signInTools, startAt, wrongCode } from '../support/sign-in';

// What ends together with a change of how a person signs in, who hears about it, and what an owner
// of a business has to show for a new number.

const ORIGIN = 'https://crm.example.com';
const PASSWORD = 'seven green boats at noon';
const HOUR = 3600_000;
let owner: Client;
let db: Database;
let base: ReturnType<typeof signInTools>;
let security: ReturnType<typeof createSecurity>;

const make = (limits: Partial<Limits> = {}) =>
  createSecurity({
    db,
    hash: base.hash,
    secrets: createPersonSecrets([{ id: 'test', key: EXAMPLE_MASTER_KEY }]),
    passkeys: createPasskeys({ appUrl: ORIGIN, name: 'Test' }),
    log: createLogger('silent'),
    leaked: null,
    limits: { ...LIMITS, ...limits },
  });

beforeAll(async () => {
  startAt(660);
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
const now = (token: string) => base.sessions.open(token);
const alertsOf = (userId: string) => security.alerts.list(userId);
const countOf = async (userId: string, wanted: string) =>
  (await alertsOf(userId)).filter(({ kind }) => kind === wanted).length;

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
async function addPasskey({ person }: Newcomer) {
  const proof = requireProof(person);
  const device = new TestDevice(ORIGIN);
  const asked = (await security.account.askNewPasskey(person, proof))!;
  const answer = device.register(asked.options);
  const input = { step: asked.step, answer, name: 'My phone' };
  const result = await security.account.addPasskey(person, proof, input);
  if (result.kind !== 'added') throw new Error(result.kind);
  return { device, codes: result.codes };
}
/** Another session of somebody with an authenticator. The code takes the next time step. */
async function secondSession({ phone }: Newcomer, code: string) {
  const first = await base.codes.check(await base.ask(phone));
  if (first.kind !== 'second_factor') throw new Error(first.kind);
  const input = { step: first.step, code, browser: {} };
  return signedIn(await security.signIn.withSecondCode(input));
}
const beginRecovery = async ({ phone }: Newcomer, code: string) => {
  const begun = await security.recovery.begin({ phone, code, address: newAddress() });
  if (begun.kind !== 'step') throw new Error(begun.kind);
  return begun.step;
};
const secondStep = async ({ phone }: Newcomer) => {
  const first = await base.codes.check(await base.ask(phone));
  if (first.kind !== 'second_factor') throw new Error(first.kind);
  return first.step;
};

describe('a second factor', () => {
  it('ends the other sessions only when it is the first, and that is a passkey too', async () => {
    const one = await newcomer();
    const older = await newcomer(one.phone);
    const { codes } = await addPasskey(one);
    expect(await now(older.token)).toBeNull();
    expect(await now(one.token)).not.toBeNull();

    // This one showed both proofs. It stays, but has to show again who is there.
    const other = await secondSession(one, codes[0]!);
    expect((await now(other.token))!.provedNow).toBe(true);
    await addAuthenticator(one);
    expect((await now(other.token))!.provedNow).toBe(false);
    expect((await now(one.token))!.provedNow).toBe(true);
  });

  it('is not missed by a sign-in at the same moment', async () => {
    const one = await newcomer();
    const proof = requireProof(one.person);
    await security.account.startAuthenticator(one.person, proof);
    const { key } = (await security.account.pendingAuthenticator(one.person, proof, 'Test'))!;
    const asked = await Promise.all([base.ask(one.phone), base.ask(one.phone)]);
    const [added, ...others] = await Promise.all([
      security.account.confirmAuthenticator(one.person, proof, authenticatorCode(key, new Date())),
      ...asked.map((code) => base.codes.check(code)),
    ]);
    expect(added.kind).toBe('added');
    for (const other of others) {
      if (other.kind === 'signed_in') expect(await now(other.token)).toBeNull();
      else expect(other.kind).toBe('second_factor');
    }
  });
});

describe('what was begun and proved before', () => {
  it('ends when the authenticator is removed', async () => {
    const one = await newcomer();
    const { codes } = await addAuthenticator(one);
    const [step, recovery] = [await secondStep(one), await beginRecovery(one, codes[0]!)];
    await security.account.removeAuthenticator(one.person, requireProof(one.person));
    expect(await security.signIn.second(step)).toBeNull();
    expect(await security.recovery.personOf(recovery)).toBeNull();
  });

  it('ends when all others are signed out', async () => {
    const one = await newcomer();
    const { codes } = await addAuthenticator(one);
    const [step, recovery] = [await secondStep(one), await beginRecovery(one, codes[0]!)];
    await security.account.endOtherSessions(one.person, requireProof(one.person));
    expect(await security.signIn.second(step)).toBeNull();
    expect(await security.recovery.personOf(recovery)).toBeNull();
    const again = await secondStep(one);
    await base.sessions.signOutEverywhere(one.userId, { type: 'user', id: one.userId });
    expect(await security.signIn.second(again)).toBeNull();
  });

  it('ends with new recovery codes: proofs of other sessions, and codes for a proof', async () => {
    const one = await newcomer();
    const { codes } = await addAuthenticator(one);
    const other = await secondSession(one, codes[0]!);
    const use = { purpose: 'prove_again', userId: one.userId } as const;
    const { challenge } = await base.ask(one.phone, { use });
    await security.account.newRecoveryCodes(one.person, requireProof(one.person));
    expect((await now(other.token))!.provedNow).toBe(false);
    expect((await now(one.token))!.provedNow).toBe(true);
    expect(await base.codes.waiting(challenge, use)).toBeNull();
  });

  it('ends when the password is removed, also a proof with it', async () => {
    const one = await newcomer();
    await security.account.setPassword(one.person, requireProof(one.person), PASSWORD);
    const other = await newcomer(one.phone);
    expect(await security.prove.withPassword(other.person, PASSWORD)).toEqual({ kind: 'proved' });
    await security.account.removePassword(one.person, requireProof(one.person));
    expect((await now(other.token))!.provedNow).toBe(false);
    expect(await security.prove.withPassword(other.person, PASSWORD)).toEqual({ kind: 'wrong' });
  });

  it('cannot be finished by a request at the same moment', async () => {
    const one = await newcomer();
    const { codes } = await addAuthenticator(one);
    const recovery = await beginRecovery(one, codes[0]!);
    const use = { purpose: 'new_phone', userId: one.userId } as const;
    const code = await base.ask(newPhone(), { use });
    const [result] = await Promise.all([
      security.recovery.finish(recovery, base.codes.takeCode, code),
      security.account.newRecoveryCodes(one.person, requireProof(one.person)),
    ]);
    // Either before the new codes, and then it waits, or not at all.
    const waiting = await security.phoneChanges.waiting(one.userId);
    expect(result.kind).toBe(waiting ? 'started' : 'start_again');
    expect(await security.recovery.personOf(recovery)).toBeNull();
  });

  it('leaves the steps of other people alone', async () => {
    const [one, other] = [await newcomer(), await newcomer()];
    await addAuthenticator(other);
    const step = await secondStep(other);
    await security.account.setPassword(one.person, requireProof(one.person), PASSWORD);
    expect(await security.signIn.second(step)).not.toBeNull();
  });
});

describe('signing out one browser', () => {
  it('needs a fresh proof of the same person, but not for the own browser', async () => {
    const one = await newcomer();
    const other = await newcomer(one.phone);
    const stranger = await newcomer();
    const { sessionId } = other.person;
    await expect(security.account.endSession(one.person, sessionId)).rejects.toThrow(
      'proof.needed',
    );
    await expect(
      security.account.endSession(one.person, sessionId, requireProof(stranger.person)),
    ).rejects.toThrow('proof.needed');
    expect(await now(other.token)).not.toBeNull();
    await security.account.endSession(one.person, sessionId, requireProof(one.person));
    expect(await now(other.token)).toBeNull();
    await security.account.endSession(one.person, one.person.sessionId);
    expect(await now(one.token)).toBeNull();
  });
});

describe('the mark of a known browser', () => {
  it('counts only while its person keeps the device, for every way to guess', async () => {
    const one = await newcomer();
    const other = await newcomer(one.phone);
    // Nothing is left for strangers.
    const none = { max: 0, seconds: 60 };
    const strict = make({ number: none });
    const enter = (device?: string) =>
      strict.signIn.withPassword({
        phone: one.phone,
        password: 'not the right words',
        address: newAddress(),
        browser: { device },
      });
    const recover = (device?: string) =>
      strict.recovery.begin({
        phone: one.phone,
        code: '1'.repeat(20),
        address: newAddress(),
        device,
      });
    expect((await enter()).kind).toBe('wait');
    expect((await enter(other.device)).kind).toBe('wrong');
    expect((await recover(other.device)).kind).toBe('wrong');
    const proof = requireProof(one.person);
    await security.account.endSession(one.person, other.person.sessionId, proof);
    expect((await enter(other.device)).kind).toBe('wait');
    expect((await recover(other.device)).kind).toBe('wait');
    expect((await enter(one.device)).kind).toBe('wrong');

    // It is a new browser when it comes back, with another mark, and the person hears about it.
    const before = await countOf(one.userId, 'new_device');
    const asked = await base.ask(one.phone);
    const back = signedIn(await base.codes.check({ ...asked, device: other.device }));
    expect(back.device!.split('.')[0]).not.toBe(other.device!.split('.')[0]);
    expect(await countOf(one.userId, 'new_device')).toBe(before + 1);
  });
});

describe('an alert about guessing', () => {
  it('comes once when the limit of a session is reached, not at each attempt', async () => {
    const one = await newcomer();
    const { key } = await addAuthenticator(one);
    const attempt = (i: number) =>
      security.prove.withCode(one.person, wrongCode(authenticatorCode(key, new Date()), 7 + i));
    for (let i = 1; i < LIMITS.device.max; i++) await attempt(i);
    expect(await countOf(one.userId, 'proof_failed')).toBe(0);
    await attempt(LIMITS.device.max);
    expect(await countOf(one.userId, 'proof_failed')).toBe(1);
    expect((await attempt(20)).kind).toBe('wait');
    expect(await countOf(one.userId, 'proof_failed')).toBe(1);
  });

  it('comes also with a password, and not when the last attempt is right', async () => {
    const [one, other] = [await newcomer(), await newcomer()];
    for (const { person } of [one, other]) {
      await security.account.setPassword(person, requireProof(person), PASSWORD);
      for (let i = 1; i < LIMITS.device.max; i++) {
        await security.prove.withPassword(person, 'not the right words');
      }
    }
    await security.prove.withPassword(one.person, 'not the right words');
    await security.prove.withPassword(other.person, PASSWORD);
    expect(await countOf(one.userId, 'proof_failed')).toBe(1);
    expect(await countOf(other.userId, 'proof_failed')).toBe(0);
  });

  it('comes at a recovery from one place, and the answers do not change', async () => {
    const one = await newcomer();
    await addAuthenticator(one);
    const nobody = newPhone();
    const answers: Record<string, string[]> = {};
    for (const phone of [one.phone, nobody]) {
      const address = newAddress();
      answers[phone] = [];
      for (let i = 0; i <= LIMITS.pair.max; i++) {
        const result = await security.recovery.begin({ phone, code: '1'.repeat(20), address });
        answers[phone].push(result.kind);
      }
    }
    expect(answers[one.phone]).toEqual(answers[nobody]);
    expect(await countOf(one.userId, 'recovery_failed')).toBe(1);
  });
});

it('the first recovery codes do not speak of earlier ones', async () => {
  const one = await newcomer();
  await security.account.newRecoveryCodes(one.person, requireProof(one.person));
  expect((await alertsOf(one.userId))[0]!.kind).toBe('recovery_codes_first');
  await security.account.newRecoveryCodes(one.person, requireProof(one.person));
  expect((await alertsOf(one.userId))[0]!.kind).toBe('recovery_codes_made');
});

describe('a new number of an owner', () => {
  const start = async ({ person, userId }: Newcomer, phone = newPhone()) => {
    const code = await base.ask(phone, { use: { purpose: 'new_phone', userId } });
    return security.phoneChanges.start(person, requireProof(person), base.codes.takeCode, code);
  };
  const waitOf = async (userId: string) =>
    ((await security.phoneChanges.waiting(userId))!.readyAt.getTime() - Date.now()) / HOUR;
  /** Two businesses of this person, with one more owner in each and others who are none. */
  async function ownerOfTwo(one: Newcomer) {
    const businesses = await newBusinesses(owner, 2);
    const [others, rest]: [string[], string[]] = [[], []];
    for (const businessId of businesses) {
      await newMember(owner, businessId, { userId: one.userId, role: 'owner' });
      others.push(await newMember(owner, businessId, { role: 'owner' }));
      rest.push(await newMember(owner, businessId, { role: 'manager' }));
      rest.push(await newMember(owner, businessId, { role: 'owner', status: 'inactive' }));
    }
    return { others, rest };
  }

  it('waits 72 hours, and the other owners of all these businesses hear about it', async () => {
    const one = await newcomer();
    const { others, rest } = await ownerOfTwo(one);
    expect(await security.phoneChanges.hoursOf(one.userId)).toBe(72);
    const next = newPhone();
    expect(await start(one, next)).toEqual({ kind: 'started' });
    expect(await waitOf(one.userId)).toBeGreaterThan(72);
    for (const userId of others) {
      const rows = await alertsOf(userId);
      expect(rows.map(({ kind }) => kind)).toEqual(['owner_phone_change_started']);
      expect(JSON.stringify(rows[0]!.data)).not.toContain(one.phone);
      expect(JSON.stringify(rows[0]!.data)).not.toContain(next);
    }
    for (const userId of rest) expect(await alertsOf(userId)).toEqual([]);
    expect(await countOf(one.userId, 'owner_phone_change_started')).toBe(0);
  });

  it('waits a day for somebody who is no active owner', async () => {
    const one = await newcomer();
    const [a, b] = (await newBusinesses(owner, 2)) as [string, string];
    await newMember(owner, a, { userId: one.userId, role: 'manager' });
    await newMember(owner, b, { userId: one.userId, role: 'owner', status: 'inactive' });
    expect(await security.phoneChanges.hoursOf(one.userId)).toBe(24);
    expect(await start(one)).toEqual({ kind: 'started' });
    expect(await waitOf(one.userId)).toBeLessThan(25);
  });

  it('needs the second factor when there is one, not an older proof by SMS', async () => {
    const one = await newcomer();
    await ownerOfTwo(one);
    const { device } = await addPasskey(one);
    // The session proved itself by SMS a moment ago, before the passkey was there.
    await expect(security.phoneChanges.requireProofFor(one.person)).rejects.toThrow('proof.needed');
    await expect(start(one)).rejects.toThrow('proof.needed');
    expect(await security.phoneChanges.waiting(one.userId)).toBeNull();
    const asked = await security.prove.askPasskey(one.person);
    const answer = device.answer(asked.options);
    expect(await security.prove.withPasskey(one.person, asked.step, answer)).toEqual({
      kind: 'proved',
    });
    await security.phoneChanges.requireProofFor(one.person);
    expect(await start(one)).toEqual({ kind: 'started' });
  });

  it('is told to the other owners after a recovery too', async () => {
    const one = await newcomer();
    const { others } = await ownerOfTwo(one);
    const { codes } = await addAuthenticator(one);
    const step = await beginRecovery(one, codes[0]!);
    const use = { purpose: 'new_phone', userId: one.userId } as const;
    const code = await base.ask(newPhone(), { use });
    expect(await security.recovery.finish(step, base.codes.takeCode, code)).toEqual({
      kind: 'started',
    });
    for (const userId of others) {
      expect(await countOf(userId, 'owner_phone_change_started')).toBe(1);
    }
  });
});
