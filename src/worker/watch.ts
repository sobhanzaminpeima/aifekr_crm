import { statfs } from 'node:fs/promises';
import { z } from 'zod';
import { parseEnv } from '@/lib/env';
import { serviceChecks, createReadiness } from '@/lib/health';
import {
  dropOldErrors,
  look,
  problemsOf,
  settle,
  tellOutside,
} from '@/lib/platform/operations/watch';
import { workerState } from '@/lib/platform/product/health';
import { REDIS_PREFIX } from './heartbeat';
import type { JobDefinition } from './jobs';

/** Looks for problems and tells about them on two ways. Only where /admin is on. */
export const watch: JobDefinition = {
  name: 'watch',
  queue: 'watch',
  everyMs: 60 * 1000,
  data: z.strictObject({}),
  run: async ({ db, platform, log, signal }) => {
    if (!platform) return;
    const env = parseEnv(process.env);
    const { services } = await createReadiness(serviceChecks(env, () => db.ping()))();
    const worker = await workerState(env.CRM_REDIS_URL, REDIS_PREFIX);
    const disk = await statfs('.').catch(() => null);
    const outside = {
      services,
      jobsFailed: worker?.queues?.reduce((sum, queue) => sum + (queue.failedToday ?? 0), 0) ?? null,
      eventsDead: (await db.deadOutboxEvents(1)).total,
      diskFree: disk?.blocks ? disk.bavail / disk.blocks : null,
    };
    const { opened, resolved } = await platform.withPlatform(
      { type: 'system', id: 'watch' },
      async (scope) => {
        const seen = await look(scope, outside);
        await dropOldErrors(scope);
        return settle(scope, problemsOf(seen), seen.now);
      },
    );
    for (const incident of opened) log.error({ incident }, 'incident opened');
    for (const incident of resolved) log.info({ incident }, 'incident resolved');
    if (env.CRM_ALERT_URL && env.CRM_ALERT_SECRET) {
      const route = { url: env.CRM_ALERT_URL, secret: env.CRM_ALERT_SECRET };
      const { failed } = await tellOutside(platform, route, signal);
      if (failed > 0) log.error({ failed }, 'the outside alert way does not answer');
    }
  },
};
