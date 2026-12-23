import type { createCodes } from '@/lib/accounts/codes';
import { checkProof, type Proof } from '@/lib/accounts/proof';
import type { SignedIn } from '@/lib/accounts/session';
import { raiseAlert } from '@/lib/alerts';
import { writePlatformAudit } from '@/lib/audit';
import type { AccountsScope, Actor, Database, PersonClient } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { maskPhone } from '@/lib/phone';
import { z } from 'zod';
import { lockPerson } from './factors';

const HOUR = 60 * 60;
/** Somebody who is signed in and proved it. The database allows no less than 24 hours. */
export const CHANGE_HOURS = 24;
/** Somebody who only had one proof and no session. */
export const RECOVERY_HOURS = 72;
/** The database counts from its own clock, a moment after ours. */
const MARGIN_SECONDS = 5 * 60;

type TakeCode = ReturnType<typeof createCodes>['takeCode'];
export type StartResult =
  | { kind: 'started' }
  /** Another change waits. It has to be cancelled first. */
  | { kind: 'waiting' }
  /** Said only to somebody who has just shown that the number is the own one. */
  | { kind: 'taken' }
  | { kind: 'same' }
  | Exclude<Awaited<ReturnType<TakeCode>>, { kind: 'right' }>;

type Input = {
  userId: string;
  reason: 'change' | 'recovery';
  challenge: string | undefined;
  code: string;
};

/** Begins the waiting time, in the transaction of the caller, after the code for the new number. */
export async function beginPhoneChange(
  scope: AccountsScope,
  own: PersonClient,
  takeCode: TakeCode,
  { userId, reason, challenge, code }: Input,
): Promise<StartResult> {
  const { tx } = scope;
  const taken = await takeCode(scope, { challenge, code }, { purpose: 'new_phone', userId });
  if (taken.kind !== 'right') return taken;
  const { phone } = taken;
  const other = await scope.userWithPhone(phone);
  if (other) return { kind: other.id === userId ? 'same' : 'taken' };

  const actor: Actor = { type: 'user', id: userId };
  // Before the lock of the person, because apply_phone_change() takes the two in this order. A
  // recovery needs a stronger proof than a session, so it takes the place of an older change.
  if (reason === 'recovery') {
    for (const row of await waitingOf(own, userId)) await cancel(scope, own, actor, userId, row);
  }
  await lockPerson(tx, userId);
  if ((await waitingOf(own, userId)).length > 0) return { kind: 'waiting' };
  const seconds = (reason === 'recovery' ? RECOVERY_HOURS : CHANGE_HOURS) * HOUR + MARGIN_SECONDS;
  const [row] = await tx.$queryRaw<{ id: string }[]>`
    insert into "PhoneChange" ("userId", "reason", "newPhone", "readyAt")
    values (${userId}::uuid, ${reason}::"PhoneChangeReason", ${phone},
      clock_timestamp() + make_interval(secs => ${seconds}::int))
    returning "id"::text`;
  const masked = maskPhone(phone, 'en');
  await writePlatformAudit(
    { tx, actor },
    {
      action: 'phone_change.start',
      targetType: 'PhoneChange',
      targetId: row!.id,
      after: { userId, reason, phone: masked },
    },
  );
  await raiseAlert(scope, userId, 'phone_change_started', { phone: masked });
  return { kind: 'started' };
}

type Waiting = { id: string; newPhone: string };
const waitingOf = (own: PersonClient, userId: string) =>
  own.phoneChange.findMany({
    where: { userId, status: 'waiting' },
    select: { id: true, newPhone: true, readyAt: true, reason: true },
    orderBy: { id: 'desc' },
  });

/** False: it had ended in the meantime. */
async function cancel(
  scope: AccountsScope,
  own: PersonClient,
  actor: Actor,
  userId: string,
  { id, newPhone }: Waiting,
): Promise<boolean> {
  const { count } = await own.phoneChange.updateMany({
    where: { id, userId, status: 'waiting' },
    data: { status: 'cancelled', endedAt: new Date() },
  });
  if (count === 0) return false;
  const phone = maskPhone(newPhone, 'en');
  await writePlatformAudit(
    { tx: scope.tx, actor },
    {
      action: 'phone_change.cancel',
      targetType: 'PhoneChange',
      targetId: id,
      after: { userId, phone },
    },
  );
  await raiseAlert(scope, userId, 'phone_change_cancelled', { phone });
  return true;
}

export function createPhoneChanges(db: Pick<Database, 'withAccounts'>) {
  return {
    /** What waits now, for the pages of the account. */
    waiting: async (userId: string) =>
      (await db.withAccounts(async ({ actAs }) => waitingOf(await actAs(userId), userId)))[0] ??
      null,

    start: (
      { userId }: Pick<SignedIn, 'userId'>,
      proof: Proof,
      takeCode: TakeCode,
      input: Pick<Input, 'challenge' | 'code'>,
    ): Promise<StartResult> => {
      checkProof({ actor: { type: 'user', id: userId } }, proof);
      return db.withAccounts(async (scope) =>
        beginPhoneChange(scope, await scope.actAs(userId), takeCode, {
          ...input,
          userId,
          reason: 'change',
        }),
      );
    },

    /** From every session and without a new proof: stopping it must be easy. */
    cancel: async ({ userId }: Pick<SignedIn, 'userId'>, id: string): Promise<boolean> => {
      if (!z.uuid().safeParse(id).success) throw new AppError('not_found');
      return db.withAccounts(async (scope) => {
        const own = await scope.actAs(userId);
        const row = await own.phoneChange.findFirst({
          where: { id, userId },
          select: { id: true, newPhone: true },
        });
        if (!row) throw new AppError('not_found');
        return cancel(scope, own, { type: 'user', id: userId }, userId, row);
      });
    },
  };
}
