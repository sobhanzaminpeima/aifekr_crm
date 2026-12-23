import { endSessionsOf } from '@/lib/accounts/session';
import { raiseAlert } from '@/lib/alerts';
import { writePlatformAudit } from '@/lib/audit';
import type { Actor, Database } from '@/lib/db';
import type { Logger } from '@/lib/log';
import { maskPhone } from '@/lib/phone';
import { endBegun } from './begun';

const WORKER: Actor = { type: 'system', id: 'worker' };
const BATCH = 100;

type Db = Pick<Database, 'withAccounts' | 'duePhoneChanges'>;

/** Gives one person the new number, when its time has come. All sessions end with it. */
export const completePhoneChange = (db: Db, changeId: string, userId: string) =>
  db.withAccounts(async (scope) => {
    const { tx } = scope;
    const own = await scope.actAs(userId);
    const row = await own.phoneChange.findFirst({
      where: { id: changeId, userId },
      select: { newPhone: true },
    });
    const person = await own.user.findUnique({ where: { id: userId }, select: { phone: true } });
    // What began with the older number stops here too.
    await endBegun(tx, userId);
    const status = await scope.applyPhoneChange(changeId);
    // Cancelled a moment ago, or another worker was faster.
    if (!row || !status) return null;
    const phone = maskPhone(row.newPhone, 'en');
    await writePlatformAudit(
      { tx, actor: WORKER },
      {
        action: `phone_change.${status}`,
        targetType: 'PhoneChange',
        targetId: changeId,
        before: person?.phone ? { phone: maskPhone(person.phone, 'en') } : undefined,
        after: { userId, phone },
      },
    );
    if (status === 'done') {
      await raiseAlert(scope, userId, 'phone_changed', { phone });
      await endSessionsOf(tx, WORKER, userId, 'new_phone');
    } else if (status === 'taken') {
      await raiseAlert(scope, userId, 'phone_change_failed', { phone });
    }
    return status;
  });

/** One that fails does not stop the others. It is still due, so the next run tries it again. */
export async function completePhoneChanges(db: Db, log: Logger, signal: AbortSignal) {
  const count = { done: 0, failed: 0 };
  const seen = new Set<string>();
  while (!signal.aborted) {
    const due = (await db.duePhoneChanges(BATCH)).filter(({ changeId }) => !seen.has(changeId));
    if (due.length === 0) break;
    for (const { changeId, userId } of due) {
      if (signal.aborted) break;
      seen.add(changeId);
      try {
        if (await completePhoneChange(db, changeId, userId)) count.done += 1;
      } catch (err) {
        count.failed += 1;
        log.error({ err, changeId }, 'a change of a phone number failed');
      }
    }
  }
  return count;
}
