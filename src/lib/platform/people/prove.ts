import { writePlatformAudit } from '@/lib/audit';
import type { PlatformScope } from '@/lib/db';
import { kindOfCode, matchRecoveryCode } from '@/lib/security/factors';
import { newChallenge } from '@/lib/security/passkeys';
import { alertStaff } from '../alerts';
import { countPlatform } from '../limits';
import { markStaffProved, type StaffSession, type StrongMeans } from '../session';
import {
  allowedStaffPasskeys,
  burnStaffCode,
  staffCodesOf,
  useStaffAuthenticator,
  useStaffPasskey,
} from './factors';
import { createLimits } from './limits';
import { createStep, takeStep } from './steps';
import { asPerson, lockStaff, type PeopleTools } from './tools';

type Person = Pick<StaffSession, 'sessionId' | 'staffId'>;
export type StaffProveResult =
  | { kind: 'proved' }
  | { kind: 'wait'; seconds: number }
  | { kind: 'wrong' }
  | { kind: 'not_a_code' }
  | { kind: 'busy' };

/** Somebody who is signed in to /admin shows again who it is. The password does not count here. */
export function createStaffProve(tools: PeopleTools) {
  const { platform, hash, secrets, passkeys, log } = tools;
  const limits = createLimits(hash, tools.limits);
  const as = <T>({ staffId }: Person, fn: (scope: PlatformScope) => Promise<T>) =>
    platform.withPlatform(asPerson(staffId), fn);

  const ways = (person: Person) =>
    as(person, async ({ tx }) => {
      const { staffId } = person;
      const confirmed = { staffId, confirmedAt: { not: null } };
      return {
        passkey:
          passkeys.isPossible && (await tx.platformPasskey.count({ where: { staffId } })) > 0,
        authenticator: (await tx.platformAuthenticator.count({ where: confirmed })) > 0,
        recovery: (await tx.platformRecoveryCode.count({ where: { staffId, usedAt: null } })) > 0,
      };
    });

  const done = async (
    scope: PlatformScope,
    person: Person,
    means: StrongMeans,
  ): Promise<StaffProveResult> =>
    // The session has ended in the meantime: the next page says so.
    (await markStaffProved(scope, person, means)) ? { kind: 'proved' } : { kind: 'wrong' };

  async function wrong(
    scope: PlatformScope,
    { staffId, sessionId }: Person,
    provedWith: StrongMeans,
  ): Promise<StaffProveResult> {
    const { tx, actor } = scope;
    await writePlatformAudit(
      { tx, actor },
      {
        action: 'platform_session.proof_wrong',
        targetType: 'PlatformSession',
        targetId: sessionId,
        after: { provedWith },
      },
    );
    await limits.tell(scope, staffId);
    return { kind: 'wrong' };
  }

  async function withCode(person: Person, typed: string): Promise<StaffProveResult> {
    const { staffId, sessionId } = person;
    const means = kindOfCode(typed);
    if (!means) return { kind: 'not_a_code' };
    // Saved before anything is compared.
    const seconds = await as(person, (scope) => countPlatform(scope, limits.prove(sessionId)));
    if (seconds > 0) return { kind: 'wait', seconds };
    if (means === 'authenticator') {
      return as(person, async (scope) =>
        (await useStaffAuthenticator(scope, secrets, staffId, typed))
          ? done(scope, person, means)
          : wrong(scope, person, means),
      );
    }
    const codes = await as(person, ({ tx }) => staffCodesOf(tx, staffId));
    const match = await matchRecoveryCode(typed, codes);
    if (match.kind === 'busy') return { kind: 'busy' };
    if (match.kind === 'broken') log.error({ staffId }, 'the recovery codes cannot be read');
    return as(person, async (scope) => {
      await lockStaff(scope.tx, staffId);
      if (match.kind !== 'match' || !(await burnStaffCode(scope.tx, staffId, match.id))) {
        return wrong(scope, person, means);
      }
      await alertStaff(scope, [staffId], 'recovery_code_used', {});
      return done(scope, person, means);
    });
  }

  async function askPasskey(person: Person) {
    const challenge = newChallenge();
    const { staffId } = person;
    const { step, allow } = await as(person, async ({ tx }) => ({
      allow: await allowedStaffPasskeys(tx, staffId),
      step: await createStep(tx, { purpose: 'prove_again', staffId, challenge }),
    }));
    return { step, options: await passkeys.requestOptions(challenge, allow) };
  }

  const withPasskey = (person: Person, token: string | undefined, answer: unknown) =>
    as(person, async (scope): Promise<StaffProveResult> => {
      const { staffId } = person;
      const step = await takeStep(scope.tx, token, 'prove_again');
      const isRight =
        step?.challenge &&
        step.staffId === staffId &&
        (await useStaffPasskey(scope, passkeys, {
          staffId,
          answer,
          challenge: step.challenge,
          mustName: false,
        }));
      return isRight ? done(scope, person, 'passkey') : wrong(scope, person, 'passkey');
    });

  return { ways, withCode, askPasskey, withPasskey };
}
