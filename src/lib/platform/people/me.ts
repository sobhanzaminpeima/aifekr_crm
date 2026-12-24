import { z } from 'zod';
import { writePlatformAudit, type AuditEntry } from '@/lib/audit';
import {
  authenticatorAddress,
  checkAuthenticatorCode,
  newAuthenticatorSecret,
  newPassword,
  type NewPassword,
} from '@/lib/credentials';
import type { PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { newChallenge } from '@/lib/security/passkeys';
import { cleanLine } from '@/lib/text/normalize';
import { alertStaff } from '../alerts';
import { staffSecretPlace } from '../first-owner';
import { requirePlatformProof } from '../proof';
import { endStaffSessions, liveStaffSessions, type StaffSession } from '../session';
import { forgetStaffDevices } from './browser';
import {
  handleOf,
  makeCodes,
  MOST_PASSKEYS,
  PENDING_MS,
  savePasskey,
  saveStaffCodes,
} from './factors';
import { createStep, endBegun, takeStep } from './steps';
import { asPerson, lockStaff, type PeopleTools, type Tx } from './tools';

export const NAME_LENGTH = 60;
const NEWS = 50;

/** One line of text, or null when it is empty or too long. */
export const nameOf = (text: string): string | null => {
  const name = text.length > 500 ? '' : cleanLine(text);
  return name && [...name].length <= NAME_LENGTH ? name : null;
};
const isId = (id: string) => z.uuid().safeParse(id).success;

/**
 * The own account in /admin. Whoever is signed in changes only the own one, so there is no action of
 * a role to ask for; every change of a way to sign in needs a fresh proof. Nobody is left without a
 * second factor. The emergency account has only its codes, so it changes nothing here.
 */
export function createStaffSelf(tools: PeopleTools) {
  const { platform, hash, secrets, passkeys, leaked } = tools;
  const as = <T>({ staffId }: StaffSession, fn: (scope: PlatformScope) => Promise<T>) =>
    platform.withPlatform(asPerson(staffId), fn);
  const write = ({ tx, actor }: PlatformScope, entry: AuditEntry) =>
    writePlatformAudit({ tx, actor }, entry);
  const mayChange = (staff: StaffSession) => {
    if (staff.isEmergency) throw new AppError('access.denied');
    requirePlatformProof(staff);
  };

  const factorsOf = async (tx: Tx, staffId: string) => ({
    apps: await tx.platformAuthenticator.count({ where: { staffId, confirmedAt: { not: null } } }),
    keys: await tx.platformPasskey.count({ where: { staffId } }),
  });

  /**
   * Locks the person, ends what was begun with the older ways, and signs out everywhere else. The
   * account may have been closed or given a new link in the meantime: the session says so.
   */
  async function begin(scope: PlatformScope, { staffId, sessionId }: StaffSession) {
    const { tx } = scope;
    await lockStaff(tx, staffId);
    const isHere = await tx.platformSession.count({
      where: { id: sessionId, staffId, endedAt: null, staff: { status: 'active' } },
    });
    if (isHere === 0) throw new AppError('access.denied');
  }
  async function endOlder(
    scope: PlatformScope,
    { staffId, sessionId }: StaffSession,
    reason: 'new_password' | 'new_factor',
  ) {
    await endBegun(scope.tx, staffId);
    await endStaffSessions(scope, staffId, reason, { except: sessionId });
  }

  const overview = (staff: StaffSession) =>
    as(staff, async ({ tx }) => {
      const { staffId } = staff;
      const person = await tx.platformStaff.findUniqueOrThrow({
        where: { id: staffId },
        select: { login: true, passwordHash: true },
      });
      const { apps, keys } = await factorsOf(tx, staffId);
      return {
        login: person.login,
        password: person.passwordHash !== null,
        authenticator: apps > 0,
        passkeys: keys,
        recoveryCodes: await tx.platformRecoveryCode.count({ where: { staffId, usedAt: null } }),
        sessions: (await liveStaffSessions(tx, staffId)).length,
        unread: await tx.platformAlert.count({ where: { staffId, readAt: null } }),
      };
    });

  // ---------------------------------------------------------------- password and codes
  async function setPassword(
    staff: StaffSession,
    typed: string,
  ): Promise<{ kind: 'saved' } | Exclude<NewPassword, { kind: 'ready' }>> {
    mayChange(staff);
    const made = await newPassword(typed, leaked);
    if (made.kind !== 'ready') return made;
    const { staffId } = staff;
    await as(staff, async (scope) => {
      await begin(scope, staff);
      await scope.tx.platformStaff.updateMany({
        where: { id: staffId },
        data: { passwordHash: made.stored },
      });
      await write(scope, {
        action: 'platform_credential.change',
        targetType: 'PlatformStaff',
        targetId: staffId,
        after: { kind: 'password', leakCheck: made.leakCheck },
      });
      await alertStaff(scope, [staffId], 'password_changed', {});
      await endOlder(scope, staff, 'new_password');
    });
    return { kind: 'saved' };
  }

  /** Shown once: only the hashes are kept. */
  async function newCodes(
    staff: StaffSession,
  ): Promise<{ kind: 'made'; codes: string[] } | { kind: 'busy' }> {
    mayChange(staff);
    const made = await makeCodes();
    if (!made) return { kind: 'busy' };
    await as(staff, async (scope) => {
      await begin(scope, staff);
      await saveStaffCodes(scope, staff.staffId, made);
      await alertStaff(scope, [staff.staffId], 'recovery_codes_made', {});
      await endOlder(scope, staff, 'new_factor');
    });
    return { kind: 'made', codes: made.shown };
  }

  // ---------------------------------------------------------------- authenticator app
  const waitingFor = (tx: Tx, staffId: string) =>
    tx.platformAuthenticator.findFirst({
      where: { staffId, confirmedAt: null, createdAt: { gt: new Date(Date.now() - PENDING_MS) } },
      orderBy: { id: 'desc' },
      select: { id: true, secret: true },
    });

  /** The older app goes on until the first code of the new one is right. */
  async function startAuthenticator(staff: StaffSession): Promise<void> {
    mayChange(staff);
    const { staffId } = staff;
    const id = await platform.newId();
    await as(staff, async (scope) => {
      const { tx } = scope;
      await begin(scope, staff);
      await tx.platformAuthenticator.deleteMany({ where: { staffId, confirmedAt: null } });
      const secret = await secrets.encrypt(scope, staffSecretPlace(id), newAuthenticatorSecret());
      await tx.platformAuthenticator.createMany({ data: [{ id, staffId, secret }] });
      const target = { targetType: 'PlatformAuthenticator', targetId: id };
      await write(scope, { action: 'platform_authenticator.start', ...target, after: { staffId } });
    });
  }

  /** The key for the app, only while the first code is awaited and only after a fresh proof. */
  const pendingAuthenticator = (staff: StaffSession, issuer: string) => {
    mayChange(staff);
    return as(staff, async (scope) => {
      const { staffId } = staff;
      const row = await waitingFor(scope.tx, staffId);
      if (!row) return null;
      const { login } = await scope.tx.platformStaff.findUniqueOrThrow({
        where: { id: staffId },
        select: { login: true },
      });
      const secret = await secrets.decrypt(scope, staffSecretPlace(row.id), row.secret);
      return { key: secret, address: authenticatorAddress({ secret, issuer, account: login }) };
    });
  };

  const confirmAuthenticator = (
    staff: StaffSession,
    typed: string,
  ): Promise<{ kind: 'added' | 'wrong' | 'not_a_code' | 'expired' }> => {
    mayChange(staff);
    const { staffId } = staff;
    return as(staff, async (scope) => {
      const { tx } = scope;
      await begin(scope, staff);
      const row = await waitingFor(tx, staffId);
      if (!row) return { kind: 'expired' } as const;
      const secret = await secrets.decrypt(scope, staffSecretPlace(row.id), row.secret);
      const check = checkAuthenticatorCode(secret, typed);
      if (check.kind === 'not_a_code') return { kind: 'not_a_code' } as const;
      if (check.kind !== 'right') return { kind: 'wrong' } as const;
      await tx.platformAuthenticator.deleteMany({ where: { staffId, id: { not: row.id } } });
      await tx.platformAuthenticator.updateMany({
        where: { id: row.id },
        data: { confirmedAt: new Date(), lastUsedStep: BigInt(check.step) },
      });
      const target = { targetType: 'PlatformAuthenticator', targetId: row.id };
      await write(scope, { action: 'platform_authenticator.add', ...target, after: { staffId } });
      await alertStaff(scope, [staffId], 'factor_added', {});
      await endOlder(scope, staff, 'new_factor');
      return { kind: 'added' } as const;
    });
  };

  const removeAuthenticator = async (staff: StaffSession): Promise<void> => {
    mayChange(staff);
    const { staffId } = staff;
    await as(staff, async (scope) => {
      const { tx } = scope;
      await begin(scope, staff);
      const { apps, keys } = await factorsOf(tx, staffId);
      if (apps === 0) return;
      if (keys === 0) throw new AppError('me.last_factor');
      await tx.platformAuthenticator.deleteMany({ where: { staffId } });
      const target = { targetType: 'PlatformStaff', targetId: staffId };
      await write(scope, { action: 'platform_authenticator.remove', ...target });
      await alertStaff(scope, [staffId], 'factor_removed', {});
      await endOlder(scope, staff, 'new_factor');
    });
  };

  // ---------------------------------------------------------------- passkeys
  const listPasskeys = (staff: StaffSession) =>
    as(staff, ({ tx }) =>
      tx.platformPasskey.findMany({
        where: { staffId: staff.staffId },
        select: { id: true, name: true, createdAt: true, lastUsedAt: true, backedUp: true },
        orderBy: { id: 'asc' },
      }),
    );

  /** null: there are enough. */
  async function askNewPasskey(staff: StaffSession) {
    mayChange(staff);
    const { staffId } = staff;
    const challenge = newChallenge();
    const found = await as(staff, async ({ tx }) => {
      const rows = await tx.platformPasskey.findMany({
        where: { staffId },
        select: { credentialId: true, transports: true, webauthnUserId: true },
        orderBy: { id: 'asc' },
      });
      if (rows.length >= MOST_PASSKEYS) return null;
      const { login } = await tx.platformStaff.findUniqueOrThrow({
        where: { id: staffId },
        select: { login: true },
      });
      const step = await createStep(tx, { purpose: 'passkey_add', staffId, challenge });
      return { rows, step, login };
    });
    if (!found) return null;
    const options = await passkeys.creationOptions({
      challenge,
      label: found.login,
      webauthnUserId: found.rows[0]?.webauthnUserId ?? handleOf(hash, staffId),
      existing: found.rows.map(({ credentialId, transports }) => ({
        id: credentialId,
        transports,
      })),
    });
    return { step: found.step, options };
  }

  async function addPasskey(
    staff: StaffSession,
    input: { step: string | undefined; answer: unknown; name: string },
  ): Promise<{ kind: 'added' | 'failed' | 'name' }> {
    mayChange(staff);
    const name = nameOf(input.name);
    if (!name) return { kind: 'name' };
    const { staffId } = staff;
    return as(staff, async (scope) => {
      const { tx } = scope;
      await begin(scope, staff);
      const step = await takeStep(tx, input.step, 'passkey_add');
      if (!step?.challenge || step.staffId !== staffId) return { kind: 'failed' } as const;
      const info = await passkeys.verifyNew(input.answer, step.challenge);
      const { keys } = await factorsOf(tx, staffId);
      if (!info || keys >= MOST_PASSKEYS) return { kind: 'failed' } as const;
      if (!(await savePasskey(scope, hash, { staffId, name, info }))) {
        return { kind: 'failed' } as const;
      }
      await alertStaff(scope, [staffId], 'factor_added', {});
      await endOlder(scope, staff, 'new_factor');
      return { kind: 'added' } as const;
    });
  }

  const renamePasskey = async (staff: StaffSession, id: string, text: string): Promise<boolean> => {
    if (staff.isEmergency) throw new AppError('access.denied');
    const name = nameOf(text);
    if (!name) return false;
    if (!isId(id)) throw new AppError('not_found');
    await as(staff, async (scope) => {
      const where = { id, staffId: staff.staffId };
      const before = await scope.tx.platformPasskey.findFirst({ where, select: { name: true } });
      if (!before) throw new AppError('not_found');
      await scope.tx.platformPasskey.updateMany({ where, data: { name } });
      const target = { targetType: 'PlatformPasskey', targetId: id };
      await write(scope, { action: 'platform_passkey.rename', ...target, before, after: { name } });
    });
    return true;
  };

  const removePasskey = async (staff: StaffSession, id: string): Promise<void> => {
    mayChange(staff);
    if (!isId(id)) throw new AppError('not_found');
    const { staffId } = staff;
    await as(staff, async (scope) => {
      const { tx } = scope;
      await begin(scope, staff);
      const where = { id, staffId };
      const row = await tx.platformPasskey.findFirst({ where, select: { name: true } });
      if (!row) throw new AppError('not_found');
      const { apps, keys } = await factorsOf(tx, staffId);
      if (apps + keys < 2) throw new AppError('me.last_factor');
      await tx.platformPasskey.deleteMany({ where });
      const target = { targetType: 'PlatformPasskey', targetId: id };
      await write(scope, { action: 'platform_passkey.remove', ...target, before: { ...row } });
      await alertStaff(scope, [staffId], 'factor_removed', {});
      await endOlder(scope, staff, 'new_factor');
    });
  };

  // ---------------------------------------------------------------- sessions and alerts
  const listSessions = (staff: StaffSession) =>
    as(staff, async ({ tx }) =>
      (await liveStaffSessions(tx, staff.staffId)).map((one) => ({
        ...one,
        isThis: one.sessionId === staff.sessionId,
      })),
    );

  /** `id`: one, or every other one. Those browsers are strangers again. Needs a fresh proof. */
  const endSessions = (staff: StaffSession, id?: string): Promise<number> => {
    requirePlatformProof(staff);
    if (id !== undefined && !isId(id)) throw new AppError('not_found');
    return as(staff, async (scope) => {
      const { tx } = scope;
      const { staffId, sessionId } = staff;
      await lockStaff(tx, staffId);
      const rows = await tx.platformSession.findMany({
        where: { staffId, endedAt: null, id: id ?? { not: sessionId } },
        select: { id: true, deviceId: true },
      });
      if (id !== undefined && (rows.length === 0 || id === sessionId)) {
        throw new AppError('not_found');
      }
      const here = await tx.platformSession.findUnique({
        where: { id: sessionId },
        select: { deviceId: true },
      });
      const devices = rows.flatMap(({ deviceId }) =>
        deviceId && deviceId !== here?.deviceId ? [deviceId] : [],
      );
      if (devices.length > 0) await forgetStaffDevices(tx, staffId, devices);
      if (id !== undefined) return endStaffSessions(scope, staffId, 'sign_out', { only: id });
      await endBegun(tx, staffId);
      return endStaffSessions(scope, staffId, 'sign_out_everywhere', { except: sessionId });
    });
  };

  const listAlerts = (staff: StaffSession) =>
    as(staff, ({ tx }) =>
      tx.platformAlert.findMany({
        where: { staffId: staff.staffId },
        select: { id: true, kind: true, data: true, createdAt: true, readAt: true },
        orderBy: { id: 'desc' },
        take: NEWS,
      }),
    );

  /** One, or all. It changes nothing but the mark, so the audit does not need it. */
  const markRead = async (staff: StaffSession, id?: string): Promise<void> => {
    if (id !== undefined && !isId(id)) throw new AppError('not_found');
    await as(staff, ({ tx }) =>
      tx.platformAlert.updateMany({
        where: { staffId: staff.staffId, readAt: null, ...(id && { id }) },
        data: { readAt: new Date() },
      }),
    );
  };

  return {
    overview,
    setPassword,
    newCodes,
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
    endSessions,
    listAlerts,
    markRead,
  };
}
