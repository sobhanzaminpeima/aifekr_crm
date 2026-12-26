import { Redis } from 'ioredis';
import { z } from 'zod';
import { database, type PlatformScope } from '@/lib/db';
import { parseEnv } from '@/lib/env';
import { readReadiness } from '@/lib/health';
import { authorizePlatform } from '@/lib/platform/authorize';
import { heartbeatKey, queueCountsKey, REDIS_PREFIX, type QueueCounts } from '@/worker/heartbeat';
import { version } from '../../../../package.json';

const WAIT_MS = 2000;
const countsSchema = z.array(
  z.object({
    name: z.string(),
    waiting: z.number(),
    active: z.number(),
    delayed: z.number(),
    failed: z.number(),
    failedToday: z.number().optional(),
  }),
);

export type WorkerState = {
  /** How many workers gave a sign of life within the last seconds. */
  workers: number;
  lastSeenAt: Date | null;
  /** null: no worker has counted lately. */
  queues: QueueCounts[] | null;
};

/** What the worker leaves in Redis. The names of the computers stay there. null: no answer. */
export async function workerState(url: string, prefix: string): Promise<WorkerState | null> {
  const redis = new Redis(url, {
    lazyConnect: true,
    connectTimeout: WAIT_MS,
    commandTimeout: WAIT_MS,
    retryStrategy: () => null,
  });
  // The rejected command reports it; without a listener ioredis also prints it.
  redis.on('error', () => {});
  try {
    await redis.connect();
    const keys: string[] = [];
    let cursor = '0';
    do {
      const [next, found] = await redis.scan(
        cursor,
        'MATCH',
        heartbeatKey(prefix, '*'),
        'COUNT',
        1000,
      );
      cursor = next;
      keys.push(...found);
    } while (cursor !== '0');
    const beats = keys.length > 0 ? await redis.mget(keys) : [];
    const times = beats.flatMap((beat) => (beat ? [Date.parse(beat)] : []));
    const counts = countsSchema.safeParse(
      JSON.parse((await redis.get(queueCountsKey(prefix))) ?? 'null'),
    );
    return {
      workers: times.length,
      lastSeenAt: times.length > 0 ? new Date(Math.max(...times)) : null,
      queues: counts.success ? counts.data : null,
    };
  } catch {
    return null;
  } finally {
    redis.disconnect();
  }
}

/** Only states and numbers: no address, no name of a computer and no text of an error. */
export async function readHealth(scope: PlatformScope) {
  await authorizePlatform(scope, 'health.view');
  const { ok, services } = await readReadiness();
  return {
    ok,
    services,
    worker: await workerState(parseEnv(process.env).CRM_REDIS_URL, REDIS_PREFIX),
    waitingEvents: await scope.waitingEvents(),
    // Events of businesses that failed too often and wait for somebody.
    deadEvents: await database()
      .deadOutboxEvents(1)
      .then(({ total }) => total)
      .catch(() => null),
    version,
  };
}
export type HealthPage = Awaited<ReturnType<typeof readHealth>>;
