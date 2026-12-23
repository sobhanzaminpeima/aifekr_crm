import type { Actor, Database, EventRef, TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import type { Logger } from '@/lib/log';
import { completeEvent, failEvent, MAX_ATTEMPTS, openEvent, type ClaimedEvent } from '@/lib/outbox';
import type { EventHandler } from './events';
import { errorCode, pause, settled, withLimit } from './limit';
import { QUEUES } from './queues';

const actor: Actor = { type: 'system', id: 'worker' };
/** The lease is longer than the time limit, so nobody else starts while a handler still works. */
const LEASE_MARGIN_SECONDS = 30;
const LONGEST_PAUSE_MS = 30_000;

export type DispatcherOptions = {
  db: Pick<Database, 'withTenant' | 'claimOutboxEvents'>;
  events: EventHandler[];
  log: Logger;
  pollMs?: number;
};

type Lane = {
  queue: string;
  topics: { only?: string[]; except?: string[] };
  places: number;
  limitSeconds: number;
};

/**
 * Brings outbox events to their handlers. PostgreSQL holds everything: an event is claimed for a
 * limited time, then done, tried again later, or dead. Only failEvent() decides about another
 * attempt, so attempts do not multiply. Redis is not needed here.
 */
export function startDispatcher({ db, events, log, pollMs = 1000 }: DispatcherOptions) {
  const handlers = new Map(events.map((event) => [event.topic, event]));
  if (handlers.size < events.length) throw new Error('Two handlers have the same topic.');

  const lanes: Lane[] = Object.entries(QUEUES).flatMap(([queue, limits]) => {
    const only = events.filter((event) => event.queue === queue).map((event) => event.topic);
    return only.length > 0 ? [{ queue, topics: { only }, ...limits }] : [];
  });
  // Events nobody knows, for example from a newer version. They fail with a clear reason, are tried
  // again while the versions change, and end as dead events, where a person sees them.
  lanes.push({
    queue: 'unknown',
    topics: { except: [...handlers.keys()] },
    places: 1,
    limitSeconds: 30,
  });

  const stopping = new AbortController();
  const aborting = new AbortController();
  const claims = new Set<Promise<EventRef[]>>();
  let lastRound = Date.now();

  async function claim(lane: Lane, free: number) {
    const leaseSeconds = lane.limitSeconds + LEASE_MARGIN_SECONDS;
    const request = db.claimOutboxEvents(free, leaseSeconds, lane.topics);
    claims.add(request);
    try {
      return await request;
    } finally {
      claims.delete(request);
    }
  }

  async function handle(lane: Lane, { eventId, businessId }: EventRef) {
    const eventLog = log.child({ eventId, businessId, queue: lane.queue });
    const inTenant = <T>(fn: (scope: TenantScope) => Promise<T>) =>
      db.withTenant({ businessId, actor }, fn);
    let event: ClaimedEvent | null = null;
    try {
      event = await inTenant((scope) => openEvent(scope, eventId));
      if (!event) {
        eventLog.error('the event stopped its worker too often, or is no longer in work');
        return;
      }
      const claimed = event;
      const handler = handlers.get(claimed.topic);
      if (!handler) throw new AppError('outbox.unknown_topic');
      await withLimit(lane.limitSeconds * 1000, aborting.signal, (signal) =>
        handler.run(claimed, { businessId, inTenant, signal }),
      );
      const mine = await inTenant((scope) => completeEvent(scope, claimed));
      if (mine) eventLog.info({ topic: claimed.topic, attempt: claimed.attempts }, 'event done');
      else eventLog.warn({ topic: claimed.topic }, 'event done, but after the end of its lease');
    } catch (err) {
      await fail(event, err, eventLog, inTenant);
    }
  }

  async function fail(
    event: ClaimedEvent | null,
    err: unknown,
    eventLog: Logger,
    inTenant: <T>(fn: (scope: TenantScope) => Promise<T>) => Promise<T>,
  ) {
    const fields = { err, topic: event?.topic, attempt: event?.attempts };
    try {
      // The database keeps only the code. The full error is in the log, where it is masked.
      if (event) await inTenant((scope) => failEvent(scope, event, errorCode(err)));
      if (event && event.attempts >= MAX_ATTEMPTS) eventLog.error(fields, 'event is dead');
      else eventLog.warn(fields, 'event failed and will be tried again');
    } catch (saveError) {
      eventLog.error({ ...fields, saveError: errorCode(saveError) }, 'event waits for its lease');
    }
  }

  async function runLane(lane: Lane) {
    const inLane = new Set<Promise<void>>();
    let failures = 0;
    while (!stopping.signal.aborted) {
      const free = lane.places - inLane.size;
      let claimed: EventRef[] = [];
      try {
        if (free > 0) claimed = await claim(lane, free);
        failures = 0;
      } catch (err) {
        failures += 1;
        log.error({ err, queue: lane.queue }, 'cannot read events, the database does not answer');
      }
      lastRound = Date.now();
      for (const ref of claimed) {
        const work = handle(lane, ref).finally(() => inLane.delete(work));
        inLane.add(work);
      }
      // All places full: go on when one is free. Otherwise look again after a pause.
      if (inLane.size >= lane.places) await Promise.race(inLane);
      else await pause(Math.min(pollMs * 2 ** failures, LONGEST_PAUSE_MS), stopping.signal);
    }
    await Promise.all(inLane);
  }
  const loops = lanes.map(runLane);

  return {
    /** Milliseconds since a queue last looked for events. */
    idleMs: () => Date.now() - lastRound,

    /**
     * Takes no new events and waits for those in work. After `graceMs` it ends them: they fail and
     * another worker tries them again. True when nothing is left behind.
     */
    async stop(graceMs: number): Promise<boolean> {
      stopping.abort();
      // A claim already on its way to the database can still bring events, and they are finished too.
      void Promise.allSettled(claims).then(() => log.info('no new events are taken'));
      if (await settled(loops, graceMs)) return true;
      aborting.abort(new AppError('worker.stopping'));
      return settled(loops, 3000);
    },
  };
}
