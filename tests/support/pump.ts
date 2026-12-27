import type { Client } from 'pg';
import type { Database } from '@/lib/db';
import { EVENTS } from '@/worker/events';
import { inBusiness } from './members';

/**
 * Does the waiting work of one business as the worker does it, until there is none. `early` also takes
 * what waits for a later time.
 */
export async function pump(db: Database, owner: Client, businessId: string, early = false) {
  let done = 0;
  for (;;) {
    const { rows } = await inBusiness(owner, businessId, () =>
      owner.query<{ id: string; topic: string; payload: object; idempotencyKey: string }>(
        `select id, topic, payload, "idempotencyKey" from "OutboxEvent"
         where status = 'pending' and ($1 or "nextAttemptAt" <= clock_timestamp()) order by id limit 1`,
        [early],
      ),
    );
    const [event] = rows;
    if (!event) {
      // The clock of the database can step back a little, and what was just written is due in a moment.
      // The worker looks again and again, so this does the same.
      const { rows: soon } = await inBusiness(owner, businessId, () =>
        owner.query(
          `select pg_sleep(extract(epoch from min("nextAttemptAt") - clock_timestamp()))::text
           from "OutboxEvent" where status = 'pending'
           having min("nextAttemptAt") between clock_timestamp() and clock_timestamp() + interval '1 second'`,
        ),
      );
      if (soon.length > 0) continue;
      return done;
    }
    const handler = EVENTS.find(({ topic }) => topic === event.topic);
    if (!handler) throw new Error(`Nobody handles ${event.topic}.`);
    await handler.run(
      { ...event, payload: event.payload as never, attempts: 1 },
      {
        businessId,
        signal: AbortSignal.timeout(20_000),
        inTenant: (fn) =>
          db.withTenant({ businessId, actor: { type: 'system', id: 'worker' } }, fn),
      },
    );
    await inBusiness(owner, businessId, () =>
      owner.query(`update "OutboxEvent" set status = 'done' where id = $1`, [event.id]),
    );
    done += 1;
    if (done > 500) throw new Error('This work never ends.');
  }
}
