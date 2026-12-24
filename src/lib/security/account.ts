import { z } from 'zod';
import { forgetDevices, hasSecondFactor } from '@/lib/accounts/finish';
import { checkProof, type Proof } from '@/lib/accounts/proof';
import { endProofsOf, endSessionsOf, liveSessionsOf, type SignedIn } from '@/lib/accounts/session';
import { raiseAlert } from '@/lib/alerts';
import { writePlatformAudit, type AuditEntry } from '@/lib/audit';
import {
  authenticatorAddress,
  checkAuthenticatorCode,
  createRecoveryCodes,
  newAuthenticatorSecret,
  newPassword,
  type NewPassword,
} from '@/lib/credentials';
import type { AccountsScope, Actor, PersonClient } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { cleanLine } from '@/lib/text/normalize';
import { endBegun } from './begun';
import { lockPerson, secretPlace } from './factors';
import { newChallenge } from './passkeys';
import type { SecurityTools } from './sign-in';
import { createStep, takeStep } from './steps';

type Person = Pick<SignedIn, 'sessionId' | 'userId'>;
type Own = { scope: AccountsScope; own: PersonClient; actor: Actor };

export const NAME_LENGTH = 60;
export const MOST_PASSKEYS = 10;
/** An authenticator that waits for its first code is shown for this long. */
const PENDING_MS = 15 * 60 * 1000;

/** One line of text, or null when it is empty or too long. */
const nameOf = (text: string): string | null => {
  const name = text.length > 500 ? '' : cleanLine(text);
  return name && [...name].length <= NAME_LENGTH ? name : null;
};
const isId = (id: string) => z.uuid().safeParse(id).success;

type Codes = string[];
type MadeCodes = { shown: Codes; stored: string[] };

/**
 * What a person changes about the own account. Whoever is signed in may do it only for himself, so
 * there is no action of a role to ask for; what is sensitive needs a fresh proof instead.
 */
export function createAccount(tools: SecurityTools) {
  const { db, hash, secrets, passkeys, leaked } = tools;

  const asPerson = <T>({ userId }: Person, fn: (own: Own) => Promise<T>): Promise<T> =>
    db.withAccounts(async (scope) =>
      fn({ scope, own: await scope.actAs(userId), actor: { type: 'user', id: userId } }),
    );
  const check = ({ userId }: Person, proof: Proof) =>
    checkProof({ actor: { type: 'user', id: userId } }, proof);
  const write = ({ scope, actor }: Own, entry: AuditEntry) =>
    writePlatformAudit({ tx: scope.tx, actor }, entry);

  // ---------------------------------------------------------------- overview and name
  const overview = (person: Person) =>
    asPerson(person, async ({ scope, own }) => {
      const { userId } = person;
      const where = { userId };
      const user = await own.user.findUnique({
        where: { id: userId },
        select: { name: true, phone: true },
      });
      return {
        name: user?.name ?? null,
        phone: user?.phone ?? null,
        password: (await own.userPassword.count({ where })) > 0,
        authenticator:
          (await own.authenticator.count({
            where: { userId, confirmedAt: { not: null } },
          })) > 0,
        passkeys: await own.passkey.count({ where }),
        recoveryCodes: await own.recoveryCode.count({ where: { userId, usedAt: null } }),
        sessions: (await liveSessionsOf(scope.tx, userId)).length,
        unread: await own.alert.count({ where: { userId, readAt: null } }),
      };
    });

  const rename = async (person: Person, text: string): Promise<boolean> => {
    const name = nameOf(text);
    if (!name) return false;
    await asPerson(person, async (all) => {
      const where = { id: person.userId };
      await lockPerson(all.scope.tx, person.userId);
      const before = await all.own.user.findUnique({ where, select: { name: true } });
      if (before?.name === name) return;
      await all.own.user.update({ where, data: { name } });
      const target = { targetType: 'User', targetId: person.userId };
      await write(all, { action: 'user.rename', ...target, before, after: { name } });
    });
    return true;
  };

  // ---------------------------------------------------------------- password
  async function setPassword(
    person: Person,
    proof: Proof,
    typed: string,
  ): Promise<{ kind: 'saved' } | Exclude<NewPassword, { kind: 'ready' }>> {
    check(person, proof);
    const made = await newPassword(typed, leaked);
    if (made.kind !== 'ready') return made;
    const { userId, sessionId } = person;
    await asPerson(person, async (all) => {
      const { scope, own, actor } = all;
      await lockPerson(scope.tx, userId);
      await endBegun(scope.tx, userId);
      const had = (await own.userPassword.count({ where: { userId } })) > 0;
      const data = { hash: made.stored, fullyChecked: made.leakCheck === 'full' };
      const changedAt = new Date();
      if (had) await own.userPassword.update({ where: { userId }, data: { ...data, changedAt } });
      else await own.userPassword.create({ data: { userId, ...data } });
      await write(all, {
        action: had ? 'credential.change' : 'credential.add',
        targetType: 'User',
        targetId: userId,
        after: { kind: 'password', leakCheck: made.leakCheck },
      });
      await raiseAlert(scope, userId, 'password_changed', {});
      await endSessionsOf(scope.tx, actor, userId, 'new_password', { except: sessionId });
    });
    return { kind: 'saved' };
  }

  const removePassword = async (person: Person, proof: Proof): Promise<void> => {
    check(person, proof);
    const { userId, sessionId } = person;
    await asPerson(person, async (all) => {
      const { tx } = all.scope;
      await lockPerson(tx, userId);
      await endBegun(tx, userId);
      const { count } = await all.own.userPassword.deleteMany({ where: { userId } });
      if (count === 0) return;
      const target = { targetType: 'User', targetId: userId };
      await write(all, { action: 'credential.remove', ...target, before: { kind: 'password' } });
      await raiseAlert(all.scope, userId, 'password_removed', {});
      await endProofsOf(tx, userId, { except: sessionId });
    });
  };

  // ---------------------------------------------------------------- recovery codes
  /** Slow, so before the transaction. null: too much work at the moment. */
  async function makeCodes(): Promise<MadeCodes | null> {
    const made = await createRecoveryCodes();
    if (made.kind === 'busy') return null;
    return {
      shown: made.codes.map(({ code }) => code),
      stored: made.codes.map(({ stored }) => stored),
    };
  }
  const hasCodes = (person: Person) =>
    asPerson(
      person,
      async ({ own }) =>
        (await own.recoveryCode.count({ where: { userId: person.userId, usedAt: null } })) > 0,
    );

  /** The older ones stop here, also the used ones. */
  async function saveCodes(all: Own, userId: string, { stored }: MadeCodes) {
    const { count } = await all.own.recoveryCode.deleteMany({ where: { userId } });
    await all.own.recoveryCode.createMany({ data: stored.map((hash) => ({ userId, hash })) });
    await write(all, {
      action: 'recovery_codes.create',
      targetType: 'User',
      targetId: userId,
      after: { count: stored.length },
    });
    await raiseAlert(
      all.scope,
      userId,
      count > 0 ? 'recovery_codes_made' : 'recovery_codes_first',
      {},
    );
  }

  /** Shown once: only the hashes are kept. */
  async function newRecoveryCodes(
    person: Person,
    proof: Proof,
  ): Promise<{ kind: 'made'; codes: Codes } | { kind: 'busy' }> {
    check(person, proof);
    const made = await makeCodes();
    if (!made) return { kind: 'busy' };
    await asPerson(person, async (all) => {
      const { userId, sessionId } = person;
      const { tx } = all.scope;
      await lockPerson(tx, userId);
      await endBegun(tx, userId);
      await saveCodes(all, userId, made);
      await endProofsOf(tx, userId, { except: sessionId });
    });
    return { kind: 'made', codes: made.shown };
  }

  /**
   * With the first authenticator or passkey a person needs a way back, so codes come with it. Those
   * who still have some keep them. undefined: too much work at the moment.
   */
  const codesIfNone = async (person: Person): Promise<MadeCodes | null | undefined> =>
    (await hasCodes(person)) ? null : ((await makeCodes()) ?? undefined);
  async function saveIfNone(all: Own, userId: string, made: MadeCodes | null): Promise<Codes> {
    if (!made || (await all.own.recoveryCode.count({ where: { userId, usedAt: null } })) > 0) {
      return [];
    }
    await saveCodes(all, userId, made);
    return made.shown;
  }

  /**
   * The first authenticator or passkey ends all other sessions, as a new password does: they began
   * with one proof only, and one of them may belong to somebody else. Call it before the new one is
   * saved. Every other one ends what was begun and proved with the older ways.
   */
  async function beforeNewFactor({ scope, own, actor }: Own, { userId, sessionId }: Person) {
    const { tx } = scope;
    await endBegun(tx, userId);
    if (await hasSecondFactor(own, userId)) await endProofsOf(tx, userId, { except: sessionId });
    else await endSessionsOf(tx, actor, userId, 'new_factor', { except: sessionId });
  }

  // ---------------------------------------------------------------- authenticator app
  /** False: there is one already. It has to be removed first. */
  async function startAuthenticator(person: Person, proof: Proof): Promise<boolean> {
    check(person, proof);
    const { userId } = person;
    const id = await db.newId();
    return asPerson(person, async (all) => {
      const { scope, own } = all;
      await lockPerson(scope.tx, userId);
      if ((await own.authenticator.count({ where: { userId, confirmedAt: { not: null } } })) > 0) {
        return false;
      }
      await own.authenticator.deleteMany({ where: { userId } });
      const secret = await secrets.encrypt(scope, secretPlace(id), newAuthenticatorSecret());
      await own.authenticator.create({ data: { id, userId, secret } });
      const target = { targetType: 'Authenticator', targetId: id };
      await write(all, { action: 'authenticator.start', ...target, after: { userId } });
      return true;
    });
  }

  const waitingFor = (own: PersonClient, userId: string) =>
    own.authenticator.findFirst({
      where: { userId, confirmedAt: null, createdAt: { gt: new Date(Date.now() - PENDING_MS) } },
      orderBy: { id: 'desc' },
      select: { id: true, secret: true },
    });

  /** The key for the app, only while the first code is awaited and only after a fresh proof. */
  const pendingAuthenticator = (person: Person, proof: Proof, issuer: string) => {
    check(person, proof);
    return asPerson(person, async ({ scope, own }) => {
      const { userId } = person;
      const row = await waitingFor(own, userId);
      if (!row) return null;
      const user = await own.user.findUnique({
        where: { id: userId },
        select: { name: true, phone: true },
      });
      const secret = await secrets.decrypt(scope, secretPlace(row.id), row.secret);
      const account = user?.name ?? user?.phone?.slice(-4) ?? '';
      return { key: secret, address: authenticatorAddress({ secret, issuer, account }) };
    });
  };

  async function confirmAuthenticator(
    person: Person,
    proof: Proof,
    typed: string,
  ): Promise<
    | { kind: 'added'; codes: Codes }
    | { kind: 'wrong' }
    | { kind: 'not_a_code' }
    | { kind: 'expired' }
    | { kind: 'busy' }
  > {
    check(person, proof);
    const made = await codesIfNone(person);
    if (made === undefined) return { kind: 'busy' };
    const { userId } = person;
    return asPerson(person, async (all) => {
      const { scope, own } = all;
      await lockPerson(scope.tx, userId);
      const row = await waitingFor(own, userId);
      if (!row) return { kind: 'expired' };
      const secret = await secrets.decrypt(scope, secretPlace(row.id), row.secret);
      const result = checkAuthenticatorCode(secret, typed);
      if (result.kind === 'not_a_code') return { kind: 'not_a_code' };
      if (result.kind !== 'right') return { kind: 'wrong' };
      await beforeNewFactor(all, person);
      await own.authenticator.update({
        where: { id: row.id },
        data: { confirmedAt: new Date(), lastUsedStep: BigInt(result.step) },
      });
      const target = { targetType: 'Authenticator', targetId: row.id };
      await write(all, { action: 'authenticator.add', ...target, after: { userId } });
      await raiseAlert(scope, userId, 'authenticator_added', {});
      return { kind: 'added', codes: await saveIfNone(all, userId, made) };
    });
  }

  const removeAuthenticator = async (person: Person, proof: Proof): Promise<void> => {
    check(person, proof);
    const { userId, sessionId } = person;
    await asPerson(person, async (all) => {
      const { scope, own, actor } = all;
      await lockPerson(scope.tx, userId);
      await endBegun(scope.tx, userId);
      const row = await own.authenticator.findFirst({
        where: { userId, confirmedAt: { not: null } },
        select: { id: true },
      });
      if (!row) return;
      await own.authenticator.deleteMany({ where: { userId } });
      const target = { targetType: 'Authenticator', targetId: row.id };
      await write(all, { action: 'authenticator.remove', ...target, before: { userId } });
      await raiseAlert(scope, userId, 'authenticator_removed', {});
      await endSessionsOf(scope.tx, actor, userId, 'factor_removed', { except: sessionId });
    });
  };

  // ---------------------------------------------------------------- passkeys
  const listPasskeys = (person: Person) =>
    asPerson(person, ({ own }) =>
      own.passkey.findMany({
        where: { userId: person.userId },
        select: { id: true, name: true, createdAt: true, lastUsedAt: true, backedUp: true },
        orderBy: { id: 'asc' },
      }),
    );

  /** The name of this person inside a passkey. It says nothing, and is the same for all of them. */
  const handleOf = (userId: string) => hash.make('webauthn-user', userId);

  /** What the browser needs to make a passkey. null: there are enough. */
  async function askNewPasskey(person: Person, proof: Proof) {
    check(person, proof);
    const { userId } = person;
    const challenge = newChallenge();
    const found = await asPerson(person, async ({ scope, own }) => {
      const rows = await own.passkey.findMany({
        where: { userId },
        select: { credentialId: true, transports: true, webauthnUserId: true },
        orderBy: { id: 'asc' },
      });
      if (rows.length >= MOST_PASSKEYS) return null;
      const user = await own.user.findUnique({
        where: { id: userId },
        select: { name: true, phone: true },
      });
      const step = await createStep(scope.tx, { purpose: 'passkey_add', userId, challenge });
      return { rows, step, label: user?.name ?? user?.phone ?? '' };
    });
    if (!found) return null;
    const options = await passkeys.creationOptions({
      challenge,
      label: found.label,
      webauthnUserId: found.rows[0]?.webauthnUserId ?? handleOf(userId),
      existing: found.rows.map(({ credentialId, transports }) => ({
        id: credentialId,
        transports,
      })),
    });
    return { step: found.step, options };
  }

  async function addPasskey(
    person: Person,
    proof: Proof,
    input: { step: string | undefined; answer: unknown; name: string },
  ): Promise<
    { kind: 'added'; codes: Codes } | { kind: 'failed' } | { kind: 'busy' } | { kind: 'name' }
  > {
    check(person, proof);
    const name = nameOf(input.name);
    if (!name) return { kind: 'name' };
    const made = await codesIfNone(person);
    if (made === undefined) return { kind: 'busy' };
    const { userId } = person;
    return asPerson(person, async (all) => {
      const { scope, own } = all;
      await lockPerson(scope.tx, userId);
      const step = await takeStep(scope.tx, input.step, 'passkey_add');
      if (!step?.challenge || step.userId !== userId) return { kind: 'failed' };
      const info = await passkeys.verifyNew(input.answer, step.challenge);
      if (!info) return { kind: 'failed' };
      const before = await own.passkey.findMany({
        where: { userId },
        select: { webauthnUserId: true },
      });
      if (before.length >= MOST_PASSKEYS) return { kind: 'failed' };
      await beforeNewFactor(all, person);
      const id = await scope.tx.$queryRaw<{ id: string }[]>`select uuidv7()::text as id`;
      const { count } = await own.passkey.createMany({
        data: [
          {
            id: id[0]!.id,
            userId,
            name,
            credentialId: info.credential.id,
            publicKey: info.credential.publicKey,
            counter: BigInt(info.credential.counter),
            transports: info.transports,
            webauthnUserId: before[0]?.webauthnUserId ?? handleOf(userId),
            deviceType: info.credentialDeviceType,
            backedUp: info.credentialBackedUp,
          },
        ],
        // Already registered, here or for somebody else.
        skipDuplicates: true,
      });
      if (count === 0) return { kind: 'failed' };
      const target = { targetType: 'Passkey', targetId: id[0]!.id };
      await write(all, { action: 'passkey.add', ...target, after: { userId, name } });
      await raiseAlert(scope, userId, 'passkey_added', { name });
      return { kind: 'added', codes: await saveIfNone(all, userId, made) };
    });
  }

  const renamePasskey = async (person: Person, id: string, text: string): Promise<boolean> => {
    const name = nameOf(text);
    if (!name) return false;
    if (!isId(id)) throw new AppError('not_found');
    await asPerson(person, async (all) => {
      const { userId } = person;
      const before = await all.own.passkey.findFirst({
        where: { id, userId },
        select: { name: true },
      });
      if (!before) throw new AppError('not_found');
      await all.own.passkey.update({ where: { id }, data: { name } });
      const target = { targetType: 'Passkey', targetId: id };
      await write(all, { action: 'passkey.rename', ...target, before, after: { name } });
    });
    return true;
  };

  const removePasskey = async (person: Person, proof: Proof, id: string): Promise<void> => {
    check(person, proof);
    if (!isId(id)) throw new AppError('not_found');
    const { userId, sessionId } = person;
    await asPerson(person, async (all) => {
      const { scope, own, actor } = all;
      await lockPerson(scope.tx, userId);
      const row = await own.passkey.findFirst({ where: { id, userId }, select: { name: true } });
      if (!row) throw new AppError('not_found');
      await endBegun(scope.tx, userId);
      await own.passkey.deleteMany({ where: { id, userId } });
      const target = { targetType: 'Passkey', targetId: id };
      await write(all, { action: 'passkey.remove', ...target, before: { userId, ...row } });
      await raiseAlert(scope, userId, 'passkey_removed', { name: row.name });
      await endSessionsOf(scope.tx, actor, userId, 'factor_removed', { except: sessionId });
    });
  };

  // ---------------------------------------------------------------- devices and sessions
  const listSessions = (person: Person) =>
    asPerson(person, async ({ scope }) =>
      (await liveSessionsOf(scope.tx, person.userId)).map((one) => ({
        ...one,
        isThis: one.sessionId === person.sessionId,
      })),
    );

  const sessionOf = async ({ scope }: Own, { userId }: Person, id: string) => {
    if (!isId(id)) throw new AppError('not_found');
    const row = (await liveSessionsOf(scope.tx, userId)).find(({ sessionId }) => sessionId === id);
    if (!row) throw new AppError('not_found');
    return row;
  };

  /** The name stays with the browser, also for its next sign-in. */
  const nameSession = async (person: Person, id: string, text: string): Promise<boolean> => {
    const name = nameOf(text);
    if (!name) return false;
    await asPerson(person, async (all) => {
      const { userId } = person;
      const row = await sessionOf(all, person, id);
      const { tx } = all.scope;
      await tx.session.updateMany({ where: { id, userId }, data: { name } });
      if (row.deviceId) {
        const where = { id: row.deviceId, userId };
        await all.own.userDevice.updateMany({ where, data: { name } });
      }
      const target = { targetType: 'Session', targetId: id };
      const before = { name: row.name };
      await write(all, { action: 'device.rename', ...target, before, after: { name } });
    });
    return true;
  };

  /**
   * Signs out one browser and forgets it: if it comes back, that is a new device again. For another
   * one than this it needs a fresh proof, or a thief could keep all real devices out one by one.
   */
  const endSession = (person: Person, id: string, proof?: Proof): Promise<void> =>
    asPerson(person, async (all) => {
      const { userId, sessionId } = person;
      const { scope, own, actor } = all;
      const row = await sessionOf(all, person, id);
      if (id !== sessionId) {
        if (!proof) throw new AppError('proof.needed');
        check(person, proof);
      }
      await endSessionsOf(scope.tx, actor, userId, 'sign_out', { only: id });
      if (row.deviceId) await forgetDevices(scope.tx, own, userId, [row.deviceId]);
    });

  /** All others, and their devices are forgotten. This browser stays signed in. */
  const endOtherSessions = async (person: Person, proof: Proof): Promise<number> => {
    check(person, proof);
    return asPerson(person, async ({ scope, own, actor }) => {
      const { userId, sessionId } = person;
      const { tx } = scope;
      await lockPerson(tx, userId);
      await endBegun(tx, userId);
      const all = await liveSessionsOf(tx, userId);
      const here = all.find((one) => one.sessionId === sessionId)?.deviceId;
      const count = await endSessionsOf(tx, actor, userId, 'sign_out_everywhere', {
        except: sessionId,
      });
      const devices = await own.userDevice.findMany({ where: { userId }, select: { id: true } });
      const others = devices.map(({ id }) => id).filter((id) => id !== here);
      if (others.length > 0) await forgetDevices(tx, own, userId, others);
      return count;
    });
  };

  return {
    overview,
    rename,
    setPassword,
    removePassword,
    newRecoveryCodes,
    startAuthenticator,
    pendingAuthenticator,
    confirmAuthenticator,
    removeAuthenticator,
    listPasskeys,
    askNewPasskey,
    addPasskey,
    renamePasskey,
    removePasskey,
    listSessions,
    nameSession,
    endSession,
    endOtherSessions,
  };
}
