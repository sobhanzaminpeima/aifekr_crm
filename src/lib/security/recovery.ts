import type { createCodes } from '@/lib/accounts/codes';
import { guessCounts } from '@/lib/accounts/guesses';
import { createKnownDevice } from '@/lib/accounts/known-device';
import { countAll, LIMITS } from '@/lib/accounts/limits';
import { raiseAlert } from '@/lib/alerts';
import { writePlatformAudit } from '@/lib/audit';
import type { AccountsScope, Actor } from '@/lib/db';
import { AppError } from '@/lib/errors';
import {
  burnRecoveryCode,
  kindOfCode,
  lockPerson,
  matchRecoveryCode,
  NOBODY,
  recoveryCodesOf,
} from './factors';
import { beginPhoneChange, tellOwners, type StartResult } from './phone-change';
import type { SecurityTools } from './sign-in';
import { createStep, endStep, findStep } from './steps';

const VISITOR: Actor = { type: 'system', id: 'recovery' };

export type RecoveryResult =
  | { kind: 'step'; step: string }
  | { kind: 'wait'; seconds: number }
  /** The number or the code. Nobody hears which one. */
  | { kind: 'wrong' }
  | { kind: 'not_a_code' }
  | { kind: 'busy' };

/**
 * For somebody whose phone number is lost: the old number and a recovery code. That is only one
 * proof, so it opens no session. It starts a change of the number with a long waiting time, which
 * every open session shows and can stop. A code of the app is not enough: whoever knows the number
 * could guess its six digits over a long time, and there is no other proof before it. Without any
 * proof there is no way either.
 */
export function createRecovery(tools: SecurityTools) {
  const { db, hash, log, limits = LIMITS } = tools;
  const devices = createKnownDevice(hash);

  /** Opens the second page. The person must be active, but nobody hears if that is the reason. */
  async function passed(scope: AccountsScope, userId: string) {
    await writePlatformAudit(
      { tx: scope.tx, actor: { type: 'user', id: userId } },
      {
        action: 'recovery.first_proof',
        targetType: 'User',
        targetId: userId,
        after: { provedWith: 'recovery_code' },
      },
    );
    return {
      kind: 'step',
      step: await createStep(scope.tx, { purpose: 'recovery', userId }),
    } as const;
  }

  /** `isLast`: a limit is reached with this one. The person hears about it, the visitor does not. */
  async function wrong(scope: AccountsScope, userId: string, isLast: boolean) {
    if (isLast && userId !== NOBODY) await raiseAlert(scope, userId, 'recovery_failed', {});
    await writePlatformAudit(
      { tx: scope.tx, actor: VISITOR },
      {
        action: 'recovery.wrong',
        targetType: 'User',
        targetId: userId === NOBODY ? 'nobody' : userId,
      },
    );
    return { kind: 'wrong' } as const;
  }

  async function begin(input: {
    phone: string;
    code: string;
    address: string | null;
    device?: string;
  }): Promise<RecoveryResult> {
    const { phone, code, address } = input;
    // A code of the app counts as a wrong one, and is compared with nothing.
    if (!kindOfCode(code)) return { kind: 'not_a_code' };
    const refused = await db.withAccounts(async (scope) => {
      const known = await devices.knownId(scope, input.device, phone);
      return countAll(scope.tx, guessCounts(hash, 'recovery', { phone, address, known }), limits);
    });
    if (refused.waitSeconds > 0) {
      log.warn({ limit: refused.refusedBy }, 'a recovery was refused by a limit');
      return { kind: 'wait', seconds: refused.waitSeconds };
    }
    // Those of this number. The limits of a place and of the server have another reason.
    const isLast = refused.reached.some((name) => ['pair', 'number', 'device'].includes(name));
    const find = async (scope: AccountsScope) => {
      const user = await scope.userWithPhone(phone);
      const userId = user?.isActive ? user.id : NOBODY;
      return { userId, own: await scope.actAs(userId) };
    };

    const { userId, codes } = await db.withAccounts(async (scope) => {
      const found = await find(scope);
      return { userId: found.userId, codes: await recoveryCodesOf(found.own, found.userId) };
    });
    const match = await matchRecoveryCode(code, codes);
    if (match.kind === 'busy') return { kind: 'busy' };
    if (match.kind === 'broken') log.error({ userId }, 'the recovery codes cannot be read');
    return db.withAccounts(async (scope): Promise<RecoveryResult> => {
      const { userId: now, own } = await find(scope);
      // New codes end what began with the older ones: so either before this, or after it.
      await lockPerson(scope.tx, now);
      if (match.kind !== 'match' || now !== userId) return wrong(scope, now, isLast);
      if (!(await burnRecoveryCode(own, userId, match.id))) return wrong(scope, userId, isLast);
      await raiseAlert(scope, userId, 'recovery_code_used', {});
      return passed(scope, userId);
    });
  }

  /** Whose recovery this browser has begun. null: start again. */
  const personOf = (step: string | undefined): Promise<string | null> =>
    db.withAccounts(async ({ tx }) => (await findStep(tx, step, 'recovery'))?.userId ?? null);

  /** The code for the new number was typed. When it is right, the waiting time begins. */
  async function finish(
    step: string | undefined,
    takeCode: ReturnType<typeof createCodes>['takeCode'],
    input: { challenge: string | undefined; code: string },
  ): Promise<StartResult | { kind: 'start_again' }> {
    let userId = NOBODY;
    try {
      const result = await db.withAccounts(async (scope) => {
        const found = await findStep(scope.tx, step, 'recovery');
        if (!found?.userId) return { kind: 'start_again' } as const;
        userId = found.userId;
        const own = await scope.actAs(userId);
        const began = await beginPhoneChange(scope, own, takeCode, {
          ...input,
          userId,
          reason: 'recovery',
        });
        // Ended while this waited for the person, for example by new recovery codes: take all back.
        if (began.kind === 'started' && (await endStep(scope.tx, found.id)).length === 0) {
          throw new AppError('recovery.over');
        }
        return began;
      });
      if (result.kind === 'started') await tellOwners(tools, userId);
      return result;
    } catch (error) {
      if (error instanceof AppError && error.code === 'recovery.over') {
        return { kind: 'start_again' };
      }
      throw error;
    }
  }

  return { begin, personOf, finish };
}
