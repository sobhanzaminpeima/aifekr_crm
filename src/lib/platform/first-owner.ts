import { writePlatformAudit } from '@/lib/audit';
import {
  checkAuthenticatorCode,
  createRecoveryCodes,
  newPassword,
  type LeakedRanges,
} from '@/lib/credentials';
import type { PersonSecrets } from '@/lib/crypto/person-secrets';
import type { Platform } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { parsePhone } from '@/lib/phone';
import { cleanLine } from '@/lib/text/normalize';

const LOGIN = /^[a-z][a-z0-9.-]{2,39}$/;
const MAX_NAME = 100;

/** What a person types at the sign-in of /admin, or null when it cannot be one. */
export const cleanLogin = (typed: string): string | null => {
  const login = typed.trim().toLowerCase();
  return LOGIN.test(login) ? login : null;
};

/** The place of an encrypted secret of our own people, for PersonSecrets. */
export const staffSecretPlace = (rowId: string) => ({
  purpose: 'PlatformAuthenticator.secret',
  rowId,
});

export type FirstOwner = {
  login: string;
  name: string;
  /** Only for messages. Empty: none. */
  phone: string;
  password: string;
  /** Of newAuthenticatorSecret(), and the code that the app shows for it now. */
  secret: string;
  code: string;
};

/** Has anybody been added yet? Then the first owner exists, and everybody else is added in /admin. */
export const hasPlatformStaff = (platform: Platform): Promise<boolean> =>
  platform.withPlatform(
    { type: 'system', id: 'first-owner' },
    async ({ tx }) => (await tx.platformStaff.count()) > 0,
  );

/**
 * Makes the first person of the platform, ready to sign in with password and authenticator app, and
 * returns the recovery codes, which are shown once. Refuses when anybody exists; the database refuses
 * it too, also for two at the same moment. Nothing secret goes into the audit.
 */
export async function createFirstOwner(
  {
    platform,
    secrets,
    leaked,
  }: {
    platform: Platform;
    secrets: PersonSecrets;
    leaked: LeakedRanges | null;
  },
  input: FirstOwner,
): Promise<{ staffId: string; codes: string[] }> {
  const login = cleanLogin(input.login);
  if (!login) throw new AppError('first_owner.login');
  const name = cleanLine(input.name);
  if (!name || name.length > MAX_NAME) throw new AppError('first_owner.name');
  const parsed = input.phone.trim() ? parsePhone(input.phone) : null;
  if (parsed && !parsed.ok) throw new AppError('first_owner.phone');
  const check = checkAuthenticatorCode(input.secret, input.code);
  if (check.kind !== 'right') throw new AppError('first_owner.code');
  if (await hasPlatformStaff(platform)) throw new AppError('first_owner.exists');
  const password = await newPassword(input.password, leaked);
  if (password.kind !== 'ready') throw new AppError(`first_owner.password_${password.kind}`);
  const made = await createRecoveryCodes();
  if (made.kind !== 'created') throw new AppError('first_owner.busy');

  const [staffId, rowId] = [await platform.newId(), await platform.newId()];
  await platform.withPlatform({ type: 'support', id: staffId }, async (scope) => {
    const { tx, actor } = scope;
    if ((await tx.platformStaff.count()) > 0) throw new AppError('first_owner.exists');
    await tx.platformStaff.create({
      data: {
        id: staffId,
        login,
        name,
        phone: parsed?.e164 ?? null,
        role: 'owner',
        passwordHash: password.stored,
      },
      select: { id: true },
    });
    await tx.platformAuthenticator.create({
      data: {
        id: rowId,
        staffId,
        secret: await secrets.encrypt(scope, staffSecretPlace(rowId), input.secret),
        lastUsedStep: BigInt(check.step),
        confirmedAt: new Date(),
      },
      select: { id: true },
    });
    await tx.platformRecoveryCode.createMany({
      data: made.codes.map(({ stored }) => ({ staffId, hash: stored })),
    });
    await writePlatformAudit(
      { tx, actor },
      {
        action: 'platform_staff.first_owner',
        targetType: 'PlatformStaff',
        targetId: staffId,
        after: { login, name, role: 'owner' },
      },
    );
  });
  return { staffId, codes: made.codes.map(({ code }) => code) };
}
