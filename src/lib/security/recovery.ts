import type { createCodes } from '@/lib/accounts/codes';
import { guessCounts } from '@/lib/accounts/guesses';
import { createKnownDevice } from '@/lib/accounts/known-device';
import { countAll, LIMITS } from '@/lib/accounts/limits';
import { raiseAlert } from '@/lib/alerts';
import { writePlatformAudit } from '@/lib/audit';
import type { AccountsScope, Actor } from '@/lib/db';
import {
  burnRecoveryCode,
  kindOfCode,
  matchRecoveryCode,
  NOBODY,
  recoveryCodesOf,
  useAuthenticatorCode,
} from './factors';
import { beginPhoneChange, type StartResult } from './phone-change';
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
 * For somebody whose phone number is lost: the old number and one more proof, a recovery code or a
 * code of the app. That is only one proof, so it opens no session. It starts a change of the number
 * with a long waiting time, which every open session shows and can stop. Without any proof there is
 * no way: otherwise everybody who knows a number could begin to take the account over.
 */
export function createRecovery(tools: SecurityTools) {
  const { db, hash, secrets, log, limits = LIMITS } = tools;
  const devices = createKnownDevice(hash);

  /** Opens the second page. The person must be active, but nobody hears if that is the reason. */
  async function passed(scope: AccountsScope, userId: string, means: string) {
    await writePlatformAudit(
      { tx: scope.tx, actor: { type: 'user', id: userId } },
      {
        action: 'recovery.first_proof',
        targetType: 'User',
        targetId: userId,
        after: { provedWith: means },
      },
    );
    return {
      kind: 'step',
      step: await createStep(scope.tx, { purpose: 'recovery', userId }),
    } as const;
  }

  async function wrong(scope: AccountsScope, userId: string) {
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
    const means = kindOfCode(code);
    if (!means) return { kind: 'not_a_code' };
    const known = devices.idOf(input.device, phone);
    const refused = await db.withAccounts(({ tx }) =>
      countAll(tx, guessCounts(hash, 'recovery', { phone, address, known }), limits),
    );
    if (refused.waitSeconds > 0) {
      log.warn({ limit: refused.refusedBy }, 'a recovery was refused by a limit');
      return { kind: 'wait', seconds: refused.waitSeconds };
    }
    const find = async (scope: AccountsScope) => {
      const user = await scope.userWithPhone(phone);
      const userId = user?.isActive ? user.id : NOBODY;
      return { userId, own: await scope.actAs(userId) };
    };
    if (means === 'authenticator') {
      return db.withAccounts(async (scope): Promise<RecoveryResult> => {
        const { userId, own } = await find(scope);
        const isRight = await useAuthenticatorCode(scope, own, secrets, userId, code);
        return isRight ? passed(scope, userId, means) : wrong(scope, userId);
      });
    }
    const { userId, codes } = await db.withAccounts(async (scope) => {
      const found = await find(scope);
      return { userId: found.userId, codes: await recoveryCodesOf(found.own, found.userId) };
    });
    const match = await matchRecoveryCode(code, codes);
    if (match.kind === 'busy') return { kind: 'busy' };
    if (match.kind === 'broken') log.error({ userId }, 'the recovery codes cannot be read');
    return db.withAccounts(async (scope): Promise<RecoveryResult> => {
      const { userId: now, own } = await find(scope);
      if (match.kind !== 'match' || now !== userId) return wrong(scope, userId);
      if (!(await burnRecoveryCode(own, userId, match.id))) return wrong(scope, userId);
      await raiseAlert(scope, userId, 'recovery_code_used', {});
      return passed(scope, userId, means);
    });
  }

  /** Whose recovery this browser has begun. null: start again. */
  const personOf = (step: string | undefined): Promise<string | null> =>
    db.withAccounts(async ({ tx }) => (await findStep(tx, step, 'recovery'))?.userId ?? null);

  /** The code for the new number was typed. When it is right, the waiting time begins. */
  const finish = (
    step: string | undefined,
    takeCode: ReturnType<typeof createCodes>['takeCode'],
    input: { challenge: string | undefined; code: string },
  ): Promise<StartResult | { kind: 'start_again' }> =>
    db.withAccounts(async (scope) => {
      const found = await findStep(scope.tx, step, 'recovery');
      if (!found?.userId) return { kind: 'start_again' };
      const { userId } = found;
      const own = await scope.actAs(userId);
      const result = await beginPhoneChange(scope, own, takeCode, {
        ...input,
        userId,
        reason: 'recovery',
      });
      if (result.kind === 'started') await endStep(scope.tx, found.id);
      return result;
    });

  return { begin, personOf, finish };
}
