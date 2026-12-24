import {
  afterFirstProof,
  finishSignIn,
  type Browser,
  type SignInResult,
} from '@/lib/accounts/finish';
import { guessCounts, secondCounts, visitCounts } from '@/lib/accounts/guesses';
import { countAll, LIMITS, type Limits } from '@/lib/accounts/limits';
import { createKnownDevice } from '@/lib/accounts/known-device';
import { writePlatformAudit } from '@/lib/audit';
import { raiseAlert } from '@/lib/alerts';
import { checkLeaked, checkPassword, hashPassword, type LeakedRanges } from '@/lib/credentials';
import type { KeyedHash } from '@/lib/crypto/keyed-hash';
import type { PersonSecrets } from '@/lib/crypto/person-secrets';
import type { AccountsScope, Actor, Database, ProofMeans } from '@/lib/db';
import type { Logger } from '@/lib/log';
import {
  burnRecoveryCode,
  kindOfCode,
  lockPerson,
  matchRecoveryCode,
  NOBODY,
  recoveryCodesOf,
  useAuthenticatorCode,
} from './factors';
import { allowedPasskeys, newChallenge, type Passkeys } from './passkeys';
import {
  countAttempt,
  createStep,
  endStep,
  findStep,
  STEP_ATTEMPTS,
  takeStep,
  type Step,
} from './steps';

const VISITOR: Actor = { type: 'system', id: 'sign-in' };

export type SecurityTools = {
  db: Pick<Database, 'withAccounts' | 'withTenant' | 'newId'>;
  hash: KeyedHash;
  secrets: PersonSecrets;
  passkeys: Passkeys;
  log: Logger;
  /** null: this server does not ask the service for leaked passwords. */
  leaked: LeakedRanges | null;
  limits?: Limits;
};

export type Wait = { kind: 'wait'; seconds: number };
export type PasswordResult =
  | SignInResult
  | Wait
  /** The number or the password. Nobody hears which one. */
  | { kind: 'wrong' }
  | { kind: 'busy' }
  | { kind: 'closed' };
export type PasskeyResult = SignInResult | { kind: 'wrong' } | { kind: 'closed' };
export type SecondResult =
  | SignInResult
  | Wait
  | { kind: 'wrong'; left: number }
  /** Not 6 and not 20 digits. It does not count as an attempt. */
  | { kind: 'not_a_code' }
  /** Too many attempts, or too late: start again. */
  | { kind: 'expired' }
  | { kind: 'busy' }
  | { kind: 'closed' };

export function createSignIn(tools: SecurityTools) {
  const { db, hash, secrets, passkeys, log, leaked, limits = LIMITS } = tools;
  const devices = createKnownDevice(hash);

  /** The last step: the account may have been closed in the meantime. */
  async function open(
    scope: AccountsScope,
    userId: string,
    means: ProofMeans,
    browser: Browser,
    next = finishSignIn,
  ): Promise<SignInResult | { kind: 'closed' }> {
    const own = await scope.actAs(userId);
    const person = await own.user.findUnique({ where: { id: userId }, select: { status: true } });
    if (person?.status !== 'active') {
      await writePlatformAudit(
        { tx: scope.tx, actor: { type: 'user', id: userId } },
        { action: 'sign_in.closed_account', targetType: 'User', targetId: userId },
      );
      return { kind: 'closed' };
    }
    return next(scope, devices, { userId, means, browser });
  }

  /**
   * With the number and the password. The same questions to the database and the same slow hash for a
   * number that nobody has, for an account without a password, and for a wrong password.
   */
  async function withPassword(input: {
    phone: string;
    password: string;
    address: string | null;
    browser: Browser;
  }): Promise<PasswordResult> {
    const { phone, password, address, browser } = input;
    // Counted and saved before the comparison, so parallel guesses are never more than allowed.
    const refused = await db.withAccounts(async (scope) => {
      const known = await devices.knownId(scope, browser.device, phone);
      const counts = guessCounts(hash, 'password', { phone, address, known });
      return countAll(scope.tx, counts, limits);
    });
    if (refused.waitSeconds > 0) {
      log.warn({ limit: refused.refusedBy }, 'a password was refused by a limit');
      return { kind: 'wait', seconds: refused.waitSeconds };
    }
    const found = await db.withAccounts(async (scope) => {
      const userId = (await scope.userWithPhone(phone))?.id ?? NOBODY;
      const own = await scope.actAs(userId);
      const row = await own.userPassword.findUnique({ where: { userId } });
      return { userId, stored: row?.hash ?? null, fullyChecked: row?.fullyChecked ?? true };
    });
    const { userId, stored } = found;
    // Outside of a transaction: it is slow, and connections are few.
    const check = await checkPassword(password, stored);
    if (check.kind === 'busy') return { kind: 'busy' };
    if (check.kind === 'broken') log.error({ userId }, 'a stored password cannot be read');
    if (check.kind !== 'right' || stored === null) {
      await db.withAccounts(({ tx }) =>
        writePlatformAudit(
          { tx, actor: VISITOR },
          {
            action: 'sign_in.wrong_password',
            targetType: 'User',
            targetId: userId === NOBODY ? 'nobody' : userId,
          },
        ),
      );
      return { kind: 'wrong' };
    }
    const result = await db.withAccounts(async (scope): Promise<PasswordResult> => {
      const own = await scope.actAs(userId);
      await lockPerson(scope.tx, userId);
      // Removed, changed, or the number moved on, while the hash was calculated.
      const same = await own.userPassword.count({ where: { userId, hash: stored } });
      const person = await own.user.findUnique({ where: { id: userId }, select: { phone: true } });
      if (same === 0 || person?.phone !== phone) return { kind: 'wrong' };
      return open(scope, userId, 'password', browser, afterFirstProof);
    });
    if (result.kind === 'signed_in' || result.kind === 'second_factor') {
      // Nothing here may stop somebody who has shown the right password.
      await refresh(userId, password, stored, check.needsUpgrade, found.fullyChecked).catch(
        (err: unknown) => log.error({ err, userId }, 'a password was not renewed'),
      );
    }
    return result;
  }

  /** Only now is the password known: hash it with today's settings, and finish an open check. */
  async function refresh(
    userId: string,
    password: string,
    stored: string,
    needsUpgrade: boolean,
    fullyChecked: boolean,
  ) {
    const next = needsUpgrade ? await hashPassword(password) : null;
    const leak = fullyChecked ? null : await checkLeaked(password, leaked);
    const isLeaked = leak?.kind === 'leaked';
    const isChecked = isLeaked || (leak?.kind === 'not_found' && leak.check === 'full');
    if (next?.kind !== 'hashed' && !isChecked) return;
    await db.withAccounts(async (scope) => {
      const own = await scope.actAs(userId);
      const { count } = await own.userPassword.updateMany({
        where: { userId, hash: stored },
        data: {
          ...(next?.kind === 'hashed' && { hash: next.stored }),
          ...(isChecked && { fullyChecked: true }),
        },
      });
      if (count === 0) return;
      await writePlatformAudit(
        { tx: scope.tx, actor: { type: 'system', id: 'sign-in' } },
        {
          action: 'credential.renewed',
          targetType: 'User',
          targetId: userId,
          after: { rehashed: next?.kind === 'hashed', checked: isChecked, leaked: isLeaked },
        },
      );
      if (isLeaked) await raiseAlert(scope, userId, 'password_leaked', {});
    });
  }

  /** What the browser needs to ask for a passkey. It names nobody. */
  async function askPasskey(address: string | null) {
    const challenge = newChallenge();
    const made = await db.withAccounts(async ({ tx }) => {
      const refused = await countAll(tx, visitCounts(hash, 'passkey', address), limits);
      if (refused.waitSeconds > 0) return { kind: 'wait', seconds: refused.waitSeconds } as const;
      const step = await createStep(tx, { purpose: 'passkey_sign_in', challenge });
      return { kind: 'asked', step } as const;
    });
    if (made.kind === 'wait') return made;
    return { ...made, options: await passkeys.requestOptions(challenge) };
  }

  /** A passkey is two proofs at once: the device, and its PIN, finger or face. */
  async function withPasskey(input: {
    step: string | undefined;
    answer: unknown;
    browser: Browser;
  }): Promise<PasskeyResult> {
    return db.withAccounts(async (scope): Promise<PasskeyResult> => {
      const step = await takeStep(scope.tx, input.step, 'passkey_sign_in');
      const credentialId = passkeys.credentialIdOf(input.answer);
      if (!step?.challenge || !credentialId) return { kind: 'wrong' };
      const userId = (await scope.userWithPasskey(credentialId)) ?? NOBODY;
      const own = await scope.actAs(userId);
      const { answer, browser } = input;
      const { challenge } = step;
      const isRight = await passkeys.use(scope, own, {
        userId,
        answer,
        challenge,
        mustName: true,
      });
      if (!isRight) {
        const target = { targetType: 'User', targetId: userId === NOBODY ? 'nobody' : userId };
        await writePlatformAudit(
          { tx: scope.tx, actor: VISITOR },
          { action: 'sign_in.wrong_passkey', ...target },
        );
        return { kind: 'wrong' };
      }
      return open(scope, userId, 'passkey', browser);
    });
  }

  /** What the page of the second proof offers. null: start again. */
  const second = (token: string | undefined) =>
    db.withAccounts(async (scope) => {
      const step = await findStep(scope.tx, token, 'second_factor');
      if (!step?.userId) return null;
      const { userId } = step;
      const own = await scope.actAs(userId);
      const authenticators = await own.authenticator.count({
        where: { userId, confirmedAt: { not: null } },
      });
      return {
        authenticator: authenticators > 0,
        passkey: passkeys.isPossible && (await own.passkey.count({ where: { userId } })) > 0,
      };
    });

  /** Counts, tells the person when somebody fails again and again, and says how many are left. */
  async function failed(scope: AccountsScope, step: Step): Promise<SecondResult> {
    const left = STEP_ATTEMPTS - step.attempts;
    const userId = step.userId!;
    await writePlatformAudit(
      { tx: scope.tx, actor: { type: 'user', id: userId } },
      {
        action: left === 0 ? 'sign_in.second_blocked' : 'sign_in.second_wrong',
        targetType: 'SecurityStep',
        targetId: step.id,
        after: { userId, attempts: step.attempts },
      },
    );
    if (left > 0) return { kind: 'wrong', left };
    await endStep(scope.tx, step.id);
    // The first proof was right, so somebody has the number or the password.
    await raiseAlert(scope, userId, 'second_factor_failed', {});
    return { kind: 'expired' };
  }

  /** With a code of the app or a recovery code. */
  async function withSecondCode(input: {
    step: string | undefined;
    code: string;
    browser: Browser;
  }): Promise<SecondResult> {
    const { code, browser } = input;
    const means = kindOfCode(code);
    if (!means) return { kind: 'not_a_code' };
    type Pending = {
      kind: 'pending';
      step: Step;
      codes: Awaited<ReturnType<typeof recoveryCodesOf>>;
    };
    const first = await db.withAccounts(async (scope): Promise<SecondResult | Pending> => {
      const found = await findStep(scope.tx, input.step, 'second_factor');
      if (!found?.userId) return { kind: 'expired' };
      const { userId } = found;
      const own = await scope.actAs(userId);
      const person = await own.user.findUnique({ where: { id: userId }, select: { phone: true } });
      const known = person?.phone
        ? await devices.knownId(scope, browser.device, person.phone)
        : null;
      const refused = await countAll(scope.tx, secondCounts(hash, userId, known), limits);
      if (refused.waitSeconds > 0) return { kind: 'wait', seconds: refused.waitSeconds };
      const step = await countAttempt(scope.tx, input.step, 'second_factor');
      if (!step) return { kind: 'expired' };
      if (means === 'recovery_code') {
        return { kind: 'pending', step, codes: await recoveryCodesOf(own, userId) };
      }
      if (!(await useAuthenticatorCode(scope, own, secrets, userId, code))) {
        return failed(scope, step);
      }
      await endStep(scope.tx, step.id);
      return open(scope, userId, means, browser);
    });
    if (first.kind !== 'pending') return first;

    const { step, codes } = first;
    const userId = step.userId!;
    const match = await matchRecoveryCode(code, codes);
    if (match.kind === 'busy') return { kind: 'busy' };
    if (match.kind === 'broken') log.error({ userId }, 'the recovery codes cannot be read');
    return db.withAccounts(async (scope): Promise<SecondResult> => {
      const own = await scope.actAs(userId);
      if (match.kind !== 'match') return failed(scope, step);
      if ((await endStep(scope.tx, step.id)).length === 0) return { kind: 'expired' };
      if (!(await burnRecoveryCode(own, userId, match.id))) return { kind: 'expired' };
      await raiseAlert(scope, userId, 'recovery_code_used', {});
      return open(scope, userId, means, browser);
    });
  }

  /** What the browser needs for a passkey as the second proof. null: start again. */
  async function askSecondPasskey(token: string | undefined) {
    const challenge = newChallenge();
    const made = await db.withAccounts(async (scope) => {
      const step = await findStep(scope.tx, token, 'second_factor');
      if (!step?.userId) return null;
      const own = await scope.actAs(step.userId);
      const allow = await allowedPasskeys(own, step.userId);
      const passkeyStep = await createStep(scope.tx, {
        purpose: 'passkey_sign_in',
        userId: step.userId,
        challenge,
      });
      return { step: passkeyStep, allow };
    });
    return (
      made && { step: made.step, options: await passkeys.requestOptions(challenge, made.allow) }
    );
  }

  async function withSecondPasskey(input: {
    step: string | undefined;
    passkeyStep: string | undefined;
    answer: unknown;
    browser: Browser;
  }): Promise<SecondResult> {
    return db.withAccounts(async (scope): Promise<SecondResult> => {
      const step = await countAttempt(scope.tx, input.step, 'second_factor');
      if (!step?.userId) return { kind: 'expired' };
      const { userId } = step;
      const own = await scope.actAs(userId);
      const asked = await takeStep(scope.tx, input.passkeyStep, 'passkey_sign_in');
      const isRight =
        asked?.challenge &&
        asked.userId === userId &&
        (await passkeys.use(scope, own, {
          userId,
          answer: input.answer,
          challenge: asked.challenge,
          mustName: false,
        }));
      if (!isRight) return failed(scope, step);
      await endStep(scope.tx, step.id);
      return open(scope, userId, 'passkey', input.browser);
    });
  }

  return {
    withPassword,
    askPasskey,
    withPasskey,
    second,
    withSecondCode,
    askSecondPasskey,
    withSecondPasskey,
  };
}
