import { Redis } from 'ioredis';
import type { Database, Platform } from '@/lib/db';
import type { Logger } from '@/lib/log';
import { startDispatcher } from './dispatcher';
import { EVENTS, type EventHandler } from './events';
import { REDIS_PREFIX, startHeartbeat } from './heartbeat';
import { JOBS, type JobDefinition } from './jobs';
import { settled } from './limit';
import { startScheduler } from './scheduler';

export { REDIS_PREFIX };
/** A queue looks for events at least every 30 seconds. After this time the worker hangs. */
const HANGS_AFTER_MS = 90_000;

export type WorkerOptions = {
  db: Database;
  /** Only where /admin is on. Without it, the work of /admin waits. */
  platform?: Platform;
  redisUrl: string;
  log: Logger;
  events?: EventHandler[];
  jobs?: JobDefinition[];
  /** Tests use their own, so they never meet the data of development. */
  prefix?: string;
  pollMs?: number;
};

export function startWorker(options: WorkerOptions) {
  const { db, redisUrl, log, events = EVENTS, jobs = JOBS, prefix = REDIS_PREFIX } = options;
  const redis = new Redis(redisUrl, {
    connectionName: 'aifekr-crm-worker',
    // BullMQ asks for null. A command waits until Redis is back.
    maxRetriesPerRequest: null,
    retryStrategy: (times) => Math.min(times * 200, 5000),
  });
  redis.on('error', (err) => log.error({ err }, 'Redis does not answer'));

  const dispatcher = startDispatcher({ db, events, log, pollMs: options.pollMs });
  const scheduler = startScheduler({ jobs, db, platform: options.platform, redis, prefix, log });
  const heartbeat = startHeartbeat(redis, prefix, () => dispatcher.idleMs() < HANGS_AFTER_MS);
  log.info({ topics: events.length, jobs: jobs.map((job) => job.name) }, 'worker started');

  return {
    /** Finishes the work in hand. False when something had to be left for another worker. */
    async stop(graceMs = 20_000): Promise<boolean> {
      const results = await Promise.all([dispatcher.stop(graceMs), scheduler.stop(graceMs)]);
      await settled([heartbeat.stop()], 1000);
      redis.disconnect();
      const complete = results.every(Boolean);
      log.info({ complete }, 'worker stopped');
      return complete;
    },
  };
}
