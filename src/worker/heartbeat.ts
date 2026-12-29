import { hostname } from 'node:os';
import type { Redis } from 'ioredis';

export const REDIS_PREFIX = 'crm';

const EVERY_MS = 5000;
const EXPIRES_SECONDS = 20;

/** One key for each computer or container, so a container can ask for its own worker. */
export const heartbeatKey = (prefix: string, host = hostname()) => `${prefix}:heartbeat:${host}`;

/** What waits in the queues, for the page of the health. The scheduler writes it. */
export const queueCountsKey = (prefix: string) => `${prefix}:queue-counts`;
export type QueueCounts = {
  name: string;
  waiting: number;
  active: number;
  delayed: number;
  failed: number;
  /** Of the last 24 hours. A failed job stays in the list for 30 days. */
  failedToday?: number;
};

/** Writes a sign of life that disappears by itself. `isWell` is false when the worker hangs. */
export function startHeartbeat(redis: Redis, prefix: string, isWell: () => boolean) {
  const key = heartbeatKey(prefix);
  const beat = () => {
    // Without a connection a command would only wait in memory.
    if (redis.status !== 'ready' || !isWell()) return;
    redis.set(key, new Date().toISOString(), 'EX', EXPIRES_SECONDS).catch(() => {});
  };
  const timer = setInterval(beat, EVERY_MS);
  redis.on('ready', beat);
  return {
    async stop() {
      clearInterval(timer);
      redis.off('ready', beat);
      if (redis.status === 'ready') await redis.del(key).catch(() => {});
    },
  };
}
