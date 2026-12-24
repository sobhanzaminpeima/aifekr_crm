import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import type { JobDefinition } from './jobs';

const BATCH = 500;
const PAUSE_MS = 50;

/** Removes in small batches with a pause, so that no lock is long and others get their turn. */
async function inBatches(remove: (limit: number) => Promise<number>, signal: AbortSignal) {
  let removed = 0;
  while (!signal.aborted) {
    const count = await remove(BATCH);
    removed += count;
    if (count < BATCH) break;
    await sleep(PAUSE_MS);
  }
  return removed;
}

export const cleanUp: JobDefinition = {
  name: 'clean-up',
  queue: 'maintenance',
  everyMs: 60 * 60 * 1000,
  data: z.strictObject({}),
  run: async ({ db, log, signal }) => {
    const events = await inBatches(db.deleteFinishedOutboxEvents, signal);
    const keys = await inBatches(db.deleteExpiredIdempotencyKeys, signal);
    const signIns = await inBatches(db.deleteOldSignInRows, signal);
    const security = await inBatches(db.deleteOldSecurityRows, signal);
    const platform = await inBatches(db.deleteOldPlatformRows, signal);
    log.info({ events, keys, signIns, security, platform }, 'old rows removed');
    // Dead events are never removed. Somebody has to look at them.
    const { total } = await db.deadOutboxEvents(1);
    if (total > 0) log.error({ total }, 'dead events are waiting: npm run dead-events');
  },
};
