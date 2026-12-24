import {
  checkAuthenticatorCode,
  createRecoveryCodes,
  newAuthenticatorSecret,
} from '@/lib/credentials';
import { writePlatformAudit } from '@/lib/audit';
import type { KeyedHash } from '@/lib/crypto/keyed-hash';
import type { PlatformScope } from '@/lib/db';
import { NOBODY, type StoredCode } from '@/lib/security/factors';
import { alertStaff } from '../alerts';
import { staffSecretPlace } from '../first-owner';
import { asPerson, type PeopleTools, type Tx } from './tools';

/** An authenticator that waits for its first code is shown for this long. */
export const PENDING_MS = 30 * 60 * 1000;
export const MOST_PASSKEYS = 10;

/** The name of a person inside a passkey. It says nothing. */
export const handleOf = (hash: KeyedHash, staffId: string) => hash.make('webauthn-staff', staffId);

/**
 * Is this the code that the app of this person shows? Each code counts once: checked and saved in one
 * statement. Without an app the same work is done.
 */
export async function useStaffAuthenticator(
  scope: PlatformScope,
  secrets: PeopleTools['secrets'],
  staffId: string,
  typed: string,
): Promise<boolean> {
  const { tx } = scope;
  const row = await tx.platformAuthenticator.findFirst({
    where: { staffId, confirmedAt: { not: null } },
    select: { id: true, secret: true },
  });
  if (!row) {
    await secrets.encrypt(scope, staffSecretPlace(NOBODY), NOBODY);
    checkAuthenticatorCode(newAuthenticatorSecret(), typed);
    return false;
  }
  const secret = await secrets.decrypt(scope, staffSecretPlace(row.id), row.secret);
  const check = checkAuthenticatorCode(secret, typed);
  if (check.kind !== 'right') return false;
  const step = BigInt(check.step);
  const { count } = await tx.platformAuthenticator.updateMany({
    where: { id: row.id, staffId, OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }] },
    data: { lastUsedStep: step },
  });
  return count === 1;
}

export const staffCodesOf = (tx: Tx, staffId: string): Promise<StoredCode[]> =>
  tx.platformRecoveryCode.findMany({
    where: { staffId, usedAt: null },
    select: { id: true, hash: true },
    orderBy: { id: 'asc' },
  });

/** False: another request has used it in the meantime, or there is a new set. */
export async function burnStaffCode(tx: Tx, staffId: string, id: string): Promise<boolean> {
  const { count } = await tx.platformRecoveryCode.updateMany({
    where: { id, staffId, usedAt: null },
    data: { usedAt: new Date() },
  });
  return count === 1;
}

export type MadeCodes = { shown: string[]; stored: string[] };
/** Slow, so before the transaction. null: too much work at the moment. */
export async function makeCodes(): Promise<MadeCodes | null> {
  const made = await createRecoveryCodes();
  if (made.kind === 'busy') return null;
  return {
    shown: made.codes.map(({ code }) => code),
    stored: made.codes.map(({ stored }) => stored),
  };
}

/** The older ones stop here, also the used ones. */
export async function saveStaffCodes(
  { tx, actor }: PlatformScope,
  staffId: string,
  { stored }: MadeCodes,
): Promise<void> {
  await tx.platformRecoveryCode.deleteMany({ where: { staffId } });
  await tx.platformRecoveryCode.createMany({ data: stored.map((hash) => ({ staffId, hash })) });
  await writePlatformAudit(
    { tx, actor },
    {
      action: 'platform_recovery_codes.create',
      targetType: 'PlatformStaff',
      targetId: staffId,
      after: { count: stored.length },
    },
  );
}

type NewPasskey = NonNullable<Awaited<ReturnType<PeopleTools['passkeys']['verifyNew']>>>;
/** False: it is registered already, here or for somebody else. */
export async function savePasskey(
  { tx, actor }: PlatformScope,
  hash: KeyedHash,
  input: { staffId: string; name: string; info: NewPasskey },
): Promise<boolean> {
  const { staffId, name, info } = input;
  const first = await tx.platformPasskey.findFirst({
    where: { staffId },
    select: { webauthnUserId: true },
  });
  const [made] = await tx.$queryRaw<{ id: string }[]>`select uuidv7()::text as id`;
  const { count } = await tx.platformPasskey.createMany({
    data: [
      {
        id: made!.id,
        staffId,
        name,
        credentialId: info.credential.id,
        publicKey: info.credential.publicKey,
        counter: BigInt(info.credential.counter),
        transports: info.transports,
        webauthnUserId: first?.webauthnUserId ?? handleOf(hash, staffId),
        deviceType: info.credentialDeviceType,
        backedUp: info.credentialBackedUp,
      },
    ],
    skipDuplicates: true,
  });
  if (count === 0) return false;
  await writePlatformAudit(
    { tx, actor },
    {
      action: 'platform_passkey.add',
      targetType: 'PlatformPasskey',
      targetId: made!.id,
      after: { staffId, name },
    },
  );
  return true;
}

export const allowedStaffPasskeys = async (tx: Tx, staffId: string) =>
  (
    await tx.platformPasskey.findMany({
      where: { staffId },
      select: { credentialId: true, transports: true },
      orderBy: { id: 'asc' },
    })
  ).map(({ credentialId, transports }) => ({ id: credentialId, transports }));

/**
 * Checks the answer of a passkey of this person and its counter. One that does not grow is a sign of a
 * copied key: refused, and the person hears about it. `mustName`: nobody was known before.
 */
export async function useStaffPasskey(
  { tx }: PlatformScope,
  passkeys: PeopleTools['passkeys'],
  input: { staffId: string; answer: unknown; challenge: string; mustName: boolean },
): Promise<boolean> {
  const { staffId, answer, challenge, mustName } = input;
  const credentialId = passkeys.credentialIdOf(answer);
  if (!credentialId) return false;
  const row = await tx.platformPasskey.findFirst({ where: { staffId, credentialId } });
  const right = await passkeys.check({ row, answer, challenge, mustName });
  if (!row || !right) return false;
  const { counter, backedUp } = right;
  const { count } = await tx.platformPasskey.updateMany({
    where: { id: row.id, staffId, counter: counter === 0n ? 0n : { lt: counter } },
    data: { counter, backedUp, lastUsedAt: new Date() },
  });
  if (count === 1) return true;
  await writePlatformAudit(
    { tx, actor: asPerson(staffId) },
    {
      action: 'platform_passkey.counter_refused',
      targetType: 'PlatformPasskey',
      targetId: row.id,
      before: { counter: row.counter },
      after: { counter },
    },
  );
  await alertStaff({ tx }, [staffId], 'passkey_suspicious', { name: row.name });
  return false;
}
