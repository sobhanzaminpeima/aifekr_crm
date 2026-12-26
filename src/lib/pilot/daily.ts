import { z } from 'zod';
import { databaseNow, type Database } from '@/lib/db';
import { dropImportLines } from '@/lib/crm/import-service';
import type { Transactions } from '@/lib/files/customer';
import type { Store } from '@/lib/files/storage';
import { passTime, prepareRenewal } from '@/lib/billing/plan';
import { openMonth } from '@/lib/billing/wallet';
import { moneyDay } from '@/lib/invoices/assistant';
import { adviserDay } from '@/lib/outreach/adviser';
import { followupDay, salesDay } from '@/lib/outreach/daily';
import { targetDay } from '@/lib/reports/targets';
import { enqueue } from '@/lib/outbox';
import { dropProductLines } from '@/lib/shop/import';
import { dayIn, wallClock } from '@/lib/time';
import { dailyCopy, dropExpired } from './archive';
import { journeys, zoneOf } from './journeys';

export const DAILY_TOPIC = 'pilot.daily';
export const dailyInput = z.strictObject({ day: z.iso.date() });
/** Copies are made at night, by the clock of the business. */
const FROM_HOUR = 2;
const PAGE = 200;

/**
 * Puts the daily work of every active business into its own event, once a day. So one business that
 * fails is tried again alone, and the others do not wait for it.
 */
export async function planDaily(
  db: Pick<Database, 'activeBusinesses' | 'withTenant'>,
  { signal, onError }: { signal: AbortSignal; onError: (businessId: string, e: unknown) => void },
): Promise<number> {
  let planned = 0;
  for (let after: string | undefined; ;) {
    const ids = await db.activeBusinesses(after, PAGE);
    for (const businessId of ids) {
      if (signal.aborted) return planned;
      try {
        await db.withTenant(
          { businessId, actor: { type: 'system', id: 'worker' } },
          async (scope) => {
            const now = await databaseNow(scope.tx);
            const { zone } = await zoneOf(scope);
            if (Number(wallClock(now, zone).time.slice(0, 2)) < FROM_HOUR) return;
            const day = dayIn(now, zone);
            await enqueue(scope, { topic: DAILY_TOPIC, payload: { day }, idempotencyKey: day });
            planned += 1;
          },
        );
      } catch (error) {
        onError(businessId, error);
      }
    }
    if (ids.length < PAGE) return planned;
    after = ids.at(-1);
  }
}

/** Everything of one business and one day. It can run again: each part knows what is done. */
export async function runDaily(run: Transactions, store: Store, signal: AbortSignal) {
  await run(async (s) => {
    await passTime(s);
    await prepareRenewal(s);
    await openMonth(s);
  });
  await run(journeys);
  await run(moneyDay);
  await run(targetDay);
  await run(salesDay);
  await run(followupDay);
  await run(adviserDay);
  await run(dropImportLines);
  await run(dropProductLines);
  await dailyCopy(run, store, signal);
  await dropExpired(run, store);
}
