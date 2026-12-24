import { Redis } from 'ioredis';
import { database } from '@/lib/db';
import { parseEnv } from '@/lib/env';
import type { Env } from '@/lib/env/schema';

type Check = () => Promise<unknown>;
export type Health = {
  ok: boolean;
  /** Only names. An address, a version or a reason would help an attacker; reasons go to the log. */
  services: Record<string, 'ok' | 'down'>;
  /** For the log: why a service is down. */
  problems: Record<string, unknown>;
};

const CHECK_MS = 2000;
const KEEP_MS = 5000;

async function redisCheck(url: string) {
  // A connection of its own: it also proves that a new one is possible, and leaves nothing open.
  const redis = new Redis(url, {
    lazyConnect: true,
    connectTimeout: CHECK_MS,
    commandTimeout: CHECK_MS,
    retryStrategy: () => null,
  });
  let reason: unknown;
  redis.on('error', (error) => (reason = error));
  try {
    await redis.connect();
    await redis.ping();
  } catch (error) {
    throw reason ?? error;
  } finally {
    redis.disconnect();
  }
}

/** Without a key: any answer that is not a server error proves that the storage runs. */
async function storageCheck(endpoint: string) {
  const response = await fetch(endpoint, {
    method: 'HEAD',
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(CHECK_MS),
  });
  if (response.status >= 500) throw new Error(`The storage answered with ${response.status}.`);
}

export const serviceChecks = (
  env: Pick<Env, 'CRM_REDIS_URL' | 'CRM_S3_ENDPOINT'>,
  ping: Check = () => database().ping(),
): Record<string, Check> => ({
  database: ping,
  redis: () => redisCheck(env.CRM_REDIS_URL),
  storage: () => storageCheck(env.CRM_S3_ENDPOINT),
});

async function withinTime(check: Check) {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('No answer in time.')), CHECK_MS);
  });
  try {
    await Promise.race([check(), late]);
  } finally {
    clearTimeout(timer);
  }
}

async function run(checks: Record<string, Check>): Promise<Health> {
  const health: Health = { ok: true, services: {}, problems: {} };
  await Promise.all(
    Object.entries(checks).map(async ([name, check]) => {
      try {
        health.services[name] = 'ok';
        await withinTime(check);
      } catch (error) {
        health.ok = false;
        health.services[name] = 'down';
        health.problems[name] = error;
      }
    }),
  );
  return health;
}

/**
 * Many callers share one round of checks, which stays valid for some seconds. So requests from
 * outside cannot load the services. `fresh` is true for the caller who started the round.
 */
export function createReadiness(checks: Record<string, Check>, keepMs = KEEP_MS) {
  let last: { until: number; health: Promise<Health> } | undefined;
  return async (): Promise<Health & { fresh: boolean }> => {
    const now = performance.now();
    if (last && now < last.until) return { ...(await last.health), fresh: false };
    // At least the time a slow round takes, so that two rounds never run together.
    const round = { until: now + Math.max(keepMs, CHECK_MS), health: run(checks) };
    last = round;
    return { ...(await round.health), fresh: true };
  };
}

let readiness: ReturnType<typeof createReadiness> | undefined;
export const readReadiness = () =>
  (readiness ??= createReadiness(serviceChecks(parseEnv(process.env))))();
