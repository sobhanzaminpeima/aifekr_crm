import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import type { Client } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { writeAudit } from '@/lib/audit';
import type { Database } from '@/lib/db/database';
import { createClient } from '@/lib/db/client';
import { createDatabase } from '@/lib/db/database';
import { AppError } from '@/lib/errors';
import { runOnce } from '@/lib/idempotency';
import { MAX_ATTEMPTS } from '@/lib/outbox';
import { retryDeadEvent } from '@/lib/outbox/dead';
import { heartbeatKey } from '@/worker/heartbeat';
import { JOBS, type JobDefinition } from '@/worker/jobs';
import { startWorker, type WorkerOptions } from '@/worker/worker';
import { actor, connect, newBusinesses, testDatabase, urls } from '../support/database';
import {
  addEvent,
  emptyOutbox,
  makeDue,
  memoryLog,
  newPrefix,
  readEvent,
  redisUrl,
  removeKeys,
  startProxy,
  testEvent,
} from '../support/worker';

let owner: Client;
let db: Database;
let a: string;
let b: string;
let prefix: string;
const clean: (() => unknown)[] = [];

beforeAll(async () => {
  owner = await connect('owner');
  db = testDatabase(10);
  [a, b] = (await newBusinesses(owner, 2)) as [string, string];
});
beforeEach(async () => {
  prefix = newPrefix();
  await emptyOutbox(owner);
});
afterEach(async () => {
  for (const step of clean.splice(0).toReversed()) await step();
  await removeKeys(prefix);
});
afterAll(async () => {
  await emptyOutbox(owner);
  await db?.close();
  await owner?.end();
});

function start(options: Partial<WorkerOptions>) {
  const { log, lines } = memoryLog();
  const worker = startWorker({ db, redisUrl, log, prefix, jobs: [], pollMs: 20, ...options });
  let stopped: Promise<boolean> | undefined;
  const stop = (graceMs = 5000) => (stopped ??= worker.stop(graceMs));
  clean.push(() => stop());
  return { stop, lines };
}
const until = <T>(check: () => T | Promise<T>) =>
  vi.waitFor(check, { timeout: 10_000, interval: 20 });
const untilStatus = (eventId: string, status: string, businessId = a) =>
  until(async () => {
    const event = await readEvent(db, businessId, eventId);
    expect(event.status).toBe(status);
    return event;
  });

describe('events', () => {
  it('tries again after a failure, with the same key, and then succeeds', async () => {
    const keys: string[] = [];
    const { lines } = start({
      events: [
        testEvent('test.flaky', async (_id, _tools, key) => {
          keys.push(key);
          if (keys.length < 3) throw new Error('no answer for 09121234567');
        }),
      ],
    });
    const { eventId } = await addEvent(db, a, 'test.flaky');
    for (const attempts of [1, 2]) {
      // Both at once: the event is also pending before the attempt, and has the number during it.
      const failed = await until(async () => {
        const event = await readEvent(db, a, eventId);
        expect(event).toMatchObject({ status: 'pending', attempts });
        return event;
      });
      expect(failed.lastError).toBe('Error');
      expect(failed.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 5000);
      expect(await makeDue(db, a, eventId, attempts - 1)).toBe(0);
      expect(await makeDue(db, a, eventId, attempts)).toBe(1);
    }
    expect(await untilStatus(eventId, 'done')).toMatchObject({ attempts: 3, lastError: null });
    expect(new Set(keys).size).toBe(1);
    // The log line belongs to the event, and hides the number.
    const warning = lines.find((line) => line.msg === 'event failed and will be tried again');
    expect(warning).toMatchObject({ businessId: a, eventId, attempt: 1, topic: 'test.flaky' });
    expect(JSON.stringify(warning)).toContain('no answer for [phone]');
  });

  it('is dead after the last attempt, and works after a person sends it again', async () => {
    let broken = true;
    const { lines } = start({
      events: [
        testEvent('test.broken', async () => {
          if (broken) throw new AppError('test.provider_down');
        }),
      ],
    });
    const { eventId } = await addEvent(db, a, 'test.broken');
    await until(async () => {
      const event = await readEvent(db, a, eventId);
      // A poll may race a claim. Never expire the next attempt's active lease.
      if (event.status === 'pending' && event.attempts > 0)
        await makeDue(db, a, eventId, event.attempts);
      expect(event.status).toBe('dead');
    });
    expect(await readEvent(db, a, eventId)).toMatchObject({
      attempts: MAX_ATTEMPTS,
      lastError: 'test.provider_down',
    });
    expect((await db.deadOutboxEvents(1)).total).toBe(1);
    expect(lines.filter((line) => line.msg === 'event is dead')).toHaveLength(1);

    broken = false;
    await db.withTenant({ businessId: a, actor }, (scope) => retryDeadEvent(scope, eventId));
    expect((await untilStatus(eventId, 'done')).attempts).toBe(1);
  });

  it('makes an unknown topic and a wrong payload visible instead of losing them', async () => {
    const handled: string[] = [];
    const { lines } = start({
      events: [testEvent('test.known', async (id) => void handled.push(id))],
    });
    const unknown = await addEvent(db, a, 'test.from_the_future');
    const wrong = await addEvent(db, a, 'test.known', { id: 'x', phone: '09121234567' });
    const failed = (eventId: string, reason: string) =>
      until(async () =>
        expect(await readEvent(db, a, eventId)).toMatchObject({
          status: 'pending',
          lastError: reason,
        }),
      );
    await failed(unknown.eventId, 'outbox.unknown_topic');
    await failed(wrong.eventId, 'ZodError');
    expect(handled).toEqual([]);
    expect(lines.filter((line) => line.level === 'warn')).toHaveLength(2);
  });

  it('two workers handle each event once, each in its own business', async () => {
    const seen: string[] = [];
    const events = [
      testEvent('test.count', async (id, { businessId, inTenant }) => {
        const own = await inTenant(({ tx }) => tx.business.findMany({ select: { id: true } }));
        expect(own).toEqual([{ id: businessId }]);
        seen.push(id);
      }),
    ];
    const wanted: string[] = [];
    for (let i = 0; i < 30; i++) {
      wanted.push((await addEvent(db, i % 2 ? a : b, 'test.count')).id);
    }
    start({ events });
    start({ events });
    await until(() => expect(seen.length).toBeGreaterThanOrEqual(30));
    await until(async () => {
      for (const businessId of [a, b]) {
        const open = await db.withTenant({ businessId, actor }, ({ tx }) =>
          tx.outboxEvent.count({ where: { status: { not: 'done' } } }),
        );
        expect(open).toBe(0);
      }
    });
    expect(seen.toSorted()).toEqual(wanted.toSorted());
  });

  it('slow work in one queue does not block another', async () => {
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    let slowRuns = 0;
    start({
      events: [
        testEvent(
          'test.slow',
          async () => {
            slowRuns += 1;
            await released;
          },
          'campaigns',
        ),
        testEvent('test.urgent', async () => {}, 'login-codes'),
      ],
    });
    const slow = [await addEvent(db, a, 'test.slow'), await addEvent(db, a, 'test.slow')];
    await until(() => expect(slowRuns).toBe(1));
    const urgent = await addEvent(db, a, 'test.urgent');
    await untilStatus(urgent.eventId, 'done');
    // The queue of campaigns has one place, so the second one still waits.
    expect(slowRuns).toBe(1);
    release();
    for (const { eventId } of slow) await untilStatus(eventId, 'done');
  });
});

describe('stopping', () => {
  it('finishes the event in hand and takes no new one', async () => {
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    let started = 0;
    const { stop } = start({
      events: [
        testEvent(
          'test.wait',
          async () => {
            started += 1;
            await released;
          },
          'reports',
        ),
      ],
    });
    const first = await addEvent(db, a, 'test.wait');
    await until(() => expect(started).toBe(1));
    const stopped = stop();
    const second = await addEvent(db, a, 'test.wait');
    release();
    expect(await stopped).toBe(true);
    expect((await readEvent(db, a, first.eventId)).status).toBe('done');
    expect(await readEvent(db, a, second.eventId)).toMatchObject({
      status: 'pending',
      attempts: 0,
    });
  });

  it('after the time limit it ends a hanging handler and gives the event back', async () => {
    let signal: AbortSignal | undefined;
    const { stop } = start({
      events: [
        testEvent('test.hang', async (_id, tools) => {
          signal = tools.signal;
          await new Promise(() => {});
        }),
      ],
    });
    const { eventId } = await addEvent(db, a, 'test.hang');
    await until(() => expect(signal).toBeDefined());
    expect(await stop(50)).toBe(true);
    expect(signal!.aborted).toBe(true);
    expect(await readEvent(db, a, eventId)).toMatchObject({
      status: 'pending',
      lastError: 'worker.stopping',
    });
  });
});

describe('a real worker process', () => {
  /** Starts one with a handler that reports the event and then waits. */
  function startProcess() {
    const child = spawn(process.execPath, ['--import', 'tsx', 'tests/support/worker-process.ts'], {
      stdio: ['ignore', 'pipe', 'inherit', 'ipc'],
      env: { ...process.env, CRM_TEST_PREFIX: prefix },
    });
    let output = '';
    child.stdout!.on('data', (data) => (output += data));
    clean.push(() => end(child));
    return { child, output: () => output };
  }
  async function end(child: ChildProcess) {
    if (child.exitCode !== null || child.signalCode) return;
    child.kill('SIGKILL');
    await once(child, 'exit');
  }

  it('is killed in the middle of an event, and another worker finishes it once', async () => {
    const { eventId, id } = await addEvent(db, a, 'process.wait');
    const { child } = startProcess();
    expect(await once(child, 'message')).toEqual([id, undefined]);
    await end(child);
    expect((await readEvent(db, a, eventId)).status).toBe('processing');

    const other = start({
      events: [
        testEvent('process.wait', async (target, { inTenant }, key) => {
          await inTenant((scope) =>
            runOnce(scope, { scope: 'test.effect', key, request: target }, async () => {
              await writeAudit(scope, { action: 'effect', targetType: 'Test', targetId: target });
              return null;
            }),
          );
        }),
      ],
    });
    // The lease of the dead worker still runs, so nobody takes the event yet.
    await until(() => expect(other.lines.some((l) => l.msg === 'worker started')).toBe(true));
    expect((await readEvent(db, a, eventId)).attempts).toBe(1);
    expect(await makeDue(db, a, eventId, 1)).toBe(0);
    expect(await makeDue(db, a, eventId, 1, 'processing')).toBe(1);
    expect((await untilStatus(eventId, 'done')).attempts).toBe(2);
    const effects = await db.withTenant({ businessId: a, actor }, ({ tx }) =>
      tx.auditLog.count({ where: { action: 'effect', targetId: id } }),
    );
    expect(effects).toBe(1);
  });

  it('on SIGTERM finishes its event and ends with code 0', async () => {
    const { eventId } = await addEvent(db, a, 'process.wait');
    const { child, output } = startProcess();
    await once(child, 'message');
    if (process.platform === 'win32') child.send('SIGTERM');
    else child.kill('SIGTERM');
    await until(() => expect(output()).toContain('no new events are taken'));
    const next = await addEvent(db, a, 'process.wait');
    const ended = once(child, 'exit');
    child.send('release');
    expect(await ended).toEqual([0, null]);
    expect((await readEvent(db, a, eventId)).status).toBe('done');
    expect((await readEvent(db, a, next.eventId)).attempts).toBe(0);
    expect(output()).toContain('"complete":true');
  });
});

describe('a service goes away and comes back', () => {
  it(
    'Redis: events go on, and jobs and the heartbeat continue afterwards',
    { timeout: 90_000 },
    async () => {
      const proxy = await startProxy(redisUrl);
      clean.push(proxy.close);
      let runs = 0;
      const tick: JobDefinition = {
        name: 'tick',
        queue: 'maintenance',
        everyMs: 100,
        data: z.strictObject({}),
        run: async () => void (runs += 1),
      };
      const { lines, stop } = start({
        redisUrl: proxy.url,
        jobs: [tick],
        events: [testEvent('test.fast', async () => {})],
      });
      const redis = new Redis(redisUrl);
      clean.push(() => redis.disconnect());
      await until(() => expect(runs).toBeGreaterThan(0));
      await until(async () => expect(await redis.exists(heartbeatKey(prefix))).toBe(1));

      proxy.cutLine();
      await until(() => expect(lines.some((l) => l.msg === 'Redis does not answer')).toBe(true));
      const { eventId } = await addEvent(db, a, 'test.fast');
      await untilStatus(eventId, 'done');
      await redis.del(heartbeatKey(prefix));

      const before = runs;
      proxy.join();
      // Usually under a second. A job whose answer was lost with the line comes back only when BullMQ
      // looks for stalled ones, which it does every 30 seconds.
      await vi.waitFor(() => expect(runs).toBeGreaterThan(before + 1), {
        timeout: 45_000,
        interval: 20,
      });
      await until(async () => expect(await redis.exists(heartbeatKey(prefix))).toBe(1));
      expect(await stop()).toBe(true);
      expect(await redis.exists(heartbeatKey(prefix))).toBe(0);
    },
  );

  it('Redis is away during the stop: the worker still ends', async () => {
    const proxy = await startProxy(redisUrl);
    clean.push(proxy.close);
    const { lines, stop } = start({ redisUrl: proxy.url, jobs: JOBS });
    await until(() => expect(lines.some((l) => l.msg === 'old rows removed')).toBe(true));
    proxy.cutLine();
    const from = performance.now();
    await stop(500);
    expect(performance.now() - from).toBeLessThan(5000);
  });

  it('PostgreSQL: the worker waits and then goes on', async () => {
    const proxy = await startProxy(urls.app);
    clean.push(proxy.close);
    const throughProxy = createDatabase(createClient(proxy.url, 5));
    clean.push(() => throughProxy.close());
    const { lines } = start({
      db: throughProxy,
      events: [testEvent('test.fast', async () => {})],
    });
    const first = await addEvent(db, a, 'test.fast');
    await untilStatus(first.eventId, 'done');

    proxy.cutLine();
    const second = await addEvent(db, a, 'test.fast');
    await until(() =>
      expect(lines.some((l) => String(l.msg).startsWith('cannot read'))).toBe(true),
    );
    proxy.join();
    await untilStatus(second.eventId, 'done');
  });
});

describe('jobs on a schedule', () => {
  it('the clean-up of the worker runs by itself and reports dead events', async () => {
    const { eventId } = await addEvent(db, a, 'test.old');
    const dead = await addEvent(db, b, 'test.dead');
    await db.withTenant(
      { businessId: a, actor },
      ({ tx }) => tx.$executeRaw`update "OutboxEvent"
        set "status" = 'done', "nextAttemptAt" = now() - interval '8 days'`,
    );
    await db.withTenant(
      { businessId: b, actor },
      ({ tx }) => tx.$executeRaw`update "OutboxEvent" set "status" = 'dead'`,
    );
    const { lines } = start({ jobs: JOBS });
    await until(() => expect(lines.some((l) => l.total === 1 && l.level === 'error')).toBe(true));
    await expect(readEvent(db, a, eventId)).rejects.toThrow();
    expect((await readEvent(db, b, dead.eventId)).status).toBe('dead');
    const done = lines.find((line) => line.msg === 'old rows removed');
    expect(done).toMatchObject({ events: 1, queue: 'maintenance', job: 'clean-up' });
    expect(done!.jobId).toBeTruthy();
  });

  it('a failed job is tried again; wrong data and unknown jobs stay as failed', async () => {
    const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });
    const queue = new Queue('maintenance', { connection, prefix });
    clean.push(async () => {
      await queue.close();
      connection.disconnect();
    });
    let runs = 0;
    const job: JobDefinition = {
      name: 'flaky',
      queue: 'maintenance',
      everyMs: 60 * 60 * 1000,
      data: z.strictObject({}),
      run: async () => {
        runs += 1;
        if (runs === 1) throw new Error('first time');
      },
    };
    start({ jobs: [job] });
    await until(() => expect(runs).toBe(1));
    // The second attempt waits 30 seconds. This test does not.
    await until(async () => {
      const waiting = (await queue.getDelayed()).find((item) => item.attemptsMade === 1);
      expect(waiting).toBeDefined();
      await waiting!.promote();
    });
    await until(() => expect(runs).toBe(2));

    await queue.add('nobody-knows-me', {});
    await queue.add('flaky', { phone: '09121234567' });
    await until(async () => expect(await queue.getFailedCount()).toBe(2));
    expect(runs).toBe(2);
  });
});
