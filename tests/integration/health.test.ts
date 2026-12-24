import { describe, expect, it } from 'vitest';
import { createReadiness, serviceChecks } from '@/lib/health';
import { parseEnv } from '@/lib/env';
import { testDatabase } from '../support/database';
import { createClient } from '@/lib/db/client';
import { createDatabase } from '@/lib/db/database';

const env = parseEnv(process.env);
/** Nothing listens on port 1. */
const closed = (url: string) => Object.assign(new URL(url), { port: '1' }).href;

async function read(checks: ReturnType<typeof serviceChecks>) {
  const { ok, services } = await createReadiness(checks)();
  return { ok, services };
}

describe('readiness', () => {
  it('is ok with the real services', async () => {
    const db = testDatabase(1);
    try {
      expect(await read(serviceChecks(env, db.ping))).toEqual({
        ok: true,
        services: { database: 'ok', redis: 'ok', storage: 'ok' },
      });
    } finally {
      await db.close();
    }
  });

  it.each(['database', 'redis', 'storage'])('names %s when it is down', async (name) => {
    const url = name === 'database' ? closed(env.CRM_DATABASE_URL) : env.CRM_DATABASE_URL;
    const db = createDatabase(createClient(url, 1));
    try {
      const changed = {
        CRM_REDIS_URL: name === 'redis' ? closed(env.CRM_REDIS_URL) : env.CRM_REDIS_URL,
        CRM_S3_ENDPOINT: name === 'storage' ? closed(env.CRM_S3_ENDPOINT) : env.CRM_S3_ENDPOINT,
      };
      const services = { database: 'ok', redis: 'ok', storage: 'ok', [name]: 'down' };
      expect(await read(serviceChecks(changed, db.ping))).toEqual({ ok: false, services });
    } finally {
      await db.close();
    }
  });

  it('does not wait for a service that hangs', async () => {
    const from = performance.now();
    const { services } = await createReadiness({ slow: () => new Promise(() => {}) })();
    expect(services).toEqual({ slow: 'down' });
    expect(performance.now() - from).toBeLessThan(4000);
  });

  it('many callers share one round', async () => {
    let rounds = 0;
    const ready = createReadiness({ one: async () => void (rounds += 1) });
    const answers = await Promise.all(Array.from({ length: 50 }, ready));
    await ready();
    expect(rounds).toBe(1);
    expect(answers.filter((answer) => answer.fresh)).toHaveLength(1);
  });
});
