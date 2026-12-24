import type { AccountsScope, PersonClient } from '@/lib/db';
import {
  checkAuthenticatorCode,
  findRecoveryCode,
  newAuthenticatorSecret,
  type RecoveryCheck,
} from '@/lib/credentials';
import type { PersonSecrets } from '@/lib/crypto/person-secrets';
import { toLatinDigits } from '@/lib/text/digits';

/** No person has this id. The same questions are asked for it, so that the time tells nothing. */
export const NOBODY = '01900000-0000-7000-8000-000000000000';
const SECRET = 'Authenticator.secret';
export const secretPlace = (rowId: string) => ({ purpose: SECRET, rowId });

/** One field takes both: a code of the app has 6 digits, a recovery code 20. */
export function kindOfCode(typed: string): 'authenticator' | 'recovery_code' | null {
  if (typed.length > 100) return null;
  const { length } = toLatinDigits(typed).replace(/\D/g, '');
  return length === 6 ? 'authenticator' : length === 20 ? 'recovery_code' : null;
}

/** For changes of what a person signs in with: one after the other. After actAs(). */
export const lockPerson = (tx: AccountsScope['tx'], userId: string) =>
  tx.$queryRaw`select 1 as one from "User" where "id" = ${userId}::uuid for no key update`;

/**
 * Is this the code that the app of this person shows? Each code counts once: its time step must be
 * later than the last one, checked and saved in one statement. Without an app the same work is done.
 */
export async function useAuthenticatorCode(
  scope: AccountsScope,
  own: PersonClient,
  secrets: PersonSecrets,
  userId: string,
  typed: string,
): Promise<boolean> {
  const row = await own.authenticator.findFirst({
    where: { userId, confirmedAt: { not: null } },
    select: { id: true, secret: true },
  });
  if (!row) {
    await secrets.encrypt(scope, secretPlace(NOBODY), NOBODY);
    checkAuthenticatorCode(newAuthenticatorSecret(), typed);
    return false;
  }
  const secret = await secrets.decrypt(scope, secretPlace(row.id), row.secret);
  const check = checkAuthenticatorCode(secret, typed);
  if (check.kind !== 'right') return false;
  const step = BigInt(check.step);
  const { count } = await own.authenticator.updateMany({
    where: { id: row.id, userId, OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }] },
    data: { lastUsedStep: step },
  });
  return count === 1;
}

export type StoredCode = { id: string; hash: string };
/** The recovery codes that still work. A new set takes the place of the older one. */
export const recoveryCodesOf = (own: PersonClient, userId: string): Promise<StoredCode[]> =>
  own.recoveryCode.findMany({
    where: { userId, usedAt: null },
    select: { id: true, hash: true },
    orderBy: { id: 'asc' },
  });

/** Slow on purpose, so call it outside of a transaction. */
export const matchRecoveryCode = async (
  typed: string,
  stored: StoredCode[],
): Promise<{ kind: 'match'; id: string } | Exclude<RecoveryCheck, { kind: 'match' }>> => {
  const result = await findRecoveryCode(
    typed,
    stored.map(({ hash }) => hash),
  );
  return result.kind === 'match' ? { kind: 'match', id: stored[result.index]!.id } : result;
};

/** False: another request has used it in the meantime, or there is a new set. */
export async function burnRecoveryCode(own: PersonClient, userId: string, id: string) {
  const { count } = await own.recoveryCode.updateMany({
    where: { id, userId, usedAt: null },
    data: { usedAt: new Date() },
  });
  return count === 1;
}
