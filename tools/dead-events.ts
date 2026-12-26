// Events that failed at every attempt, over all businesses.
//   npm run dead-events                     how many, and the oldest ones
//   npm run dead-events -- retry <id>       tries one of the shown events again
//   npm run dead-events -- retry all        tries all of them again, but not what a restore held back
//   npm run dead-events -- close <id>       ends one without running it
//   npm run dead-events -- close restored   ends all that a restore held back
import { existsSync } from 'node:fs';
import { userInfo } from 'node:os';
import { closeDatabase, database, type Actor } from '@/lib/db';
import { closeDeadEvent, HELD_BACK, readDeadEvent, retryDeadEvent } from '@/lib/outbox/dead';

const PAGE = 100;

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const db = database();
  // The audit log names the person who is signed in to this computer.
  const actor: Actor = { type: 'support', id: `dead-events:${userInfo().username}` };
  const [action = 'list', wanted] = process.argv.slice(2);
  if (action !== 'list' && !(['retry', 'close'].includes(action) && wanted)) {
    throw new Error('Usage: npm run dead-events [-- retry <id>|all | close <id>|restored]');
  }

  const { total, events } = await db.deadOutboxEvents(PAGE);
  if (action === 'list') {
    console.log(`Dead events: ${total}`);
    for (const { eventId, businessId } of events) {
      const event = await db.withTenant({ businessId, actor }, (scope) =>
        readDeadEvent(scope, eventId),
      );
      if (!event) continue;
      const time = event.createdAt.toISOString();
      console.log(
        `${eventId}  ${time}  ${event.topic}  ${event.lastError}  business ${businessId}`,
      );
    }
    return;
  }

  const isRetry = action === 'retry';
  const isMany = wanted === (isRetry ? 'all' : HELD_BACK);
  let changed = 0;
  let page = events;
  while (page.length > 0) {
    const before = changed;
    for (const { eventId, businessId } of page) {
      if (!isMany && wanted !== eventId) continue;
      const done = await db.withTenant({ businessId, actor }, async (scope) => {
        if (isRetry) return retryDeadEvent(scope, eventId, isMany);
        if (isMany && (await readDeadEvent(scope, eventId))?.lastError !== HELD_BACK) return false;
        return closeDeadEvent(scope, eventId);
      });
      if (done) changed += 1;
    }
    // At most as many as were dead at the start: an event may die again in the meantime.
    if (!isMany || changed === before || changed >= total) break;
    page = (await db.deadOutboxEvents(PAGE)).events;
  }
  console.log(`Events that ${isRetry ? 'will be tried again' : 'are closed'}: ${changed}`);
  if (changed === 0) process.exitCode = 1;
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Unknown error.');
    process.exitCode = 1;
  })
  .finally(closeDatabase);
