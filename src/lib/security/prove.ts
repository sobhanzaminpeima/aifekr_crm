import { hasSecondFactor } from '@/lib/accounts/finish';
import { proofCounts } from '@/lib/accounts/guesses';
import { countAll, LIMITS } from '@/lib/accounts/limits';
import { markProved, type SignedIn } from '@/lib/accounts/session';
import type { CodeTools, createCodes } from '@/lib/accounts/codes';
import { writePlatformAudit } from '@/lib/audit';
import { raiseAlert } from '@/lib/alerts';
import { checkPassword } from '@/lib/credentials';
import type { AccountsScope, ProofMeans } from '@/lib/db';
import {
  burnRecoveryCode,
  kindOfCode,
  lockPerson,
  matchRecoveryCode,
  recoveryCodesOf,
  useAuthenticatorCode,
} from './factors';
import { allowedPasskeys, newChallenge } from './passkeys';
import type { SecurityTools } from './sign-in';
import { createStep, takeStep } from './steps';

type Person = Pick<SignedIn, 'sessionId' | 'userId'>;
export type ProveResult =
  | { kind: 'proved' }
  | { kind: 'wait'; seconds: number }
  | { kind: 'wrong' }
  | { kind: 'not_a_code' }
  | { kind: 'busy' };
export type ProofWays = Record<'passkey' | 'authenticator' | 'recovery' | 'password', boolean> & {
  /** The number for a code by SMS, or null when a code is not enough for this person. */
  phone: string | null;
};
type TakeCode = ReturnType<typeof createCodes>['takeCode'];
type CodeResult = Awaited<ReturnType<TakeCode>>;

/**
 * A person who is signed in shows again who it is. With an authenticator or a passkey only these and
 * a recovery code count, as at the sign-in: otherwise a stolen session and the SIM card together could
 * remove the second proof.
 */
export function createProve(tools: SecurityTools) {
  const {
    db,
    hash,
    secrets,
    passkeys,
    log,
    limits = LIMITS as NonNullable<CodeTools['limits']>,
  } = tools;

  const ways = ({ userId }: Person): Promise<ProofWays> =>
    db.withAccounts(async (scope) => {
      const own = await scope.actAs(userId);
      const keys = await own.passkey.count({ where: { userId } });
      const apps = await own.authenticator.count({ where: { userId, confirmedAt: { not: null } } });
      const isStrong = keys + apps > 0;
      const codes = await own.recoveryCode.count({ where: { userId, usedAt: null } });
      const passwords = await own.userPassword.count({ where: { userId } });
      const person = await own.user.findUnique({ where: { id: userId }, select: { phone: true } });
      return {
        passkey: passkeys.isPossible && keys > 0,
        authenticator: apps > 0,
        recovery: codes > 0,
        password: !isStrong && passwords > 0,
        phone: isStrong ? null : (person?.phone ?? null),
      };
    });

  /**
   * Every attempt counts for this session, before anything is compared. `isLast`: when this one is
   * wrong too, the limit is reached and the person hears about it, once.
   */
  const count = async ({ sessionId }: Person) => {
    const { waitSeconds, reached } = await db.withAccounts(({ tx }) =>
      countAll(tx, proofCounts(hash, sessionId), limits),
    );
    const late: ProveResult | null =
      waitSeconds > 0 ? { kind: 'wait', seconds: waitSeconds } : null;
    return { late, isLast: reached.length > 0 };
  };

  async function done(
    scope: AccountsScope,
    person: Person,
    means: ProofMeans,
  ): Promise<ProveResult> {
    // The session has ended in the meantime: the next page leads to the sign-in.
    return (await markProved(scope.tx, person, means)) ? { kind: 'proved' } : { kind: 'wrong' };
  }

  async function wrong(
    scope: AccountsScope,
    { userId, sessionId }: Person,
    means: ProofMeans,
    isLast = false,
  ): Promise<ProveResult> {
    if (isLast) await raiseAlert(scope, userId, 'proof_failed', {});
    await writePlatformAudit(
      { tx: scope.tx, actor: { type: 'user', id: userId } },
      {
        action: 'session.proof_wrong',
        targetType: 'Session',
        targetId: sessionId,
        after: { provedWith: means },
      },
    );
    return { kind: 'wrong' };
  }

  /** A code of the app or a recovery code. */
  async function withCode(person: Person, typed: string): Promise<ProveResult> {
    const { userId } = person;
    const means = kindOfCode(typed);
    if (!means) return { kind: 'not_a_code' };
    const { late, isLast } = await count(person);
    if (late) return late;
    if (means === 'authenticator') {
      return db.withAccounts(async (scope) => {
        const own = await scope.actAs(userId);
        const isRight = await useAuthenticatorCode(scope, own, secrets, userId, typed);
        return isRight ? done(scope, person, means) : wrong(scope, person, means, isLast);
      });
    }
    const codes = await db.withAccounts(async ({ actAs }) =>
      recoveryCodesOf(await actAs(userId), userId),
    );
    const match = await matchRecoveryCode(typed, codes);
    if (match.kind === 'busy') return { kind: 'busy' };
    if (match.kind === 'broken') log.error({ userId }, 'the recovery codes cannot be read');
    return db.withAccounts(async (scope) => {
      const own = await scope.actAs(userId);
      if (match.kind !== 'match' || !(await burnRecoveryCode(own, userId, match.id))) {
        return wrong(scope, person, means, isLast);
      }
      await raiseAlert(scope, userId, 'recovery_code_used', {});
      return done(scope, person, means);
    });
  }

  async function withPassword(person: Person, password: string): Promise<ProveResult> {
    const { userId } = person;
    const { late, isLast } = await count(person);
    if (late) return late;
    const stored = await db.withAccounts(async ({ actAs }) => {
      const own = await actAs(userId);
      return (await own.userPassword.findUnique({ where: { userId } }))?.hash ?? null;
    });
    const check = await checkPassword(password, stored);
    if (check.kind === 'busy') return { kind: 'busy' };
    return db.withAccounts(async (scope) => {
      const own = await scope.actAs(userId);
      await lockPerson(scope.tx, userId);
      // Removed or changed while the hash was calculated.
      const isSame =
        stored !== null && (await own.userPassword.count({ where: { userId, hash: stored } })) > 0;
      const isRight = check.kind === 'right' && isSame && !(await hasSecondFactor(own, userId));
      return isRight ? done(scope, person, 'password') : wrong(scope, person, 'password', isLast);
    });
  }

  async function askPasskey({ userId }: Person) {
    const challenge = newChallenge();
    const { step, allow } = await db.withAccounts(async (scope) => {
      const own = await scope.actAs(userId);
      return {
        allow: await allowedPasskeys(own, userId),
        step: await createStep(scope.tx, { purpose: 'prove_again', userId, challenge }),
      };
    });
    return { step, options: await passkeys.requestOptions(challenge, allow) };
  }

  const withPasskey = (person: Person, token: string | undefined, answer: unknown) =>
    db.withAccounts(async (scope): Promise<ProveResult> => {
      const { userId } = person;
      const step = await takeStep(scope.tx, token, 'prove_again');
      const own = await scope.actAs(userId);
      const isRight =
        step?.challenge &&
        step.userId === userId &&
        (await passkeys.use(scope, own, {
          userId,
          answer,
          challenge: step.challenge,
          mustName: false,
        }));
      return isRight ? done(scope, person, 'passkey') : wrong(scope, person, 'passkey');
    });

  /** `takeCode` of accounts(): the attempts belong to the code itself. */
  const withPhoneCode = (
    person: Person,
    takeCode: TakeCode,
    input: { challenge: string | undefined; code: string },
  ) =>
    db.withAccounts(
      async (scope): Promise<{ kind: 'proved' } | Exclude<CodeResult, { kind: 'right' }>> => {
        const { userId } = person;
        const taken = await takeCode(scope, input, { purpose: 'prove_again', userId });
        if (taken.kind !== 'right') return taken;
        const own = await scope.actAs(userId);
        const now = await own.user.findUnique({ where: { id: userId }, select: { phone: true } });
        const isEnough = now?.phone === taken.phone && !(await hasSecondFactor(own, userId));
        if (!isEnough || !(await markProved(scope.tx, person, 'phone_code'))) {
          return { kind: 'expired' };
        }
        return { kind: 'proved' };
      },
    );

  return { ways, withCode, withPassword, askPasskey, withPasskey, withPhoneCode };
}
