import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { writeAudit } from '@/lib/audit';
import type { Database, TenantScope } from '@/lib/db/database';
import { runOnce } from '@/lib/idempotency';
import { completeEvent, enqueue, failEvent, MAX_ATTEMPTS, openEvent } from '@/lib/outbox';
import { actor, connect, newBusinesses, testDatabase } from '../support/database';

let owner: Client;
let db: Database;
let a: string;
let b: string;

beforeAll(async () => {
  owner = await connect('owner');
  db = testDatabase();
});
afterAll(async () => {
  await db?.close();
  await owner?.end();
});

const inA = <T>(fn: (scope: TenantScope) => Promise<T>) =>
  db.withTenant({ businessId: a, actor }, fn);
const effects = (key: string) =>
  inA(({ tx }) => tx.auditLog.count({ where: { action: 'effect', targetId: key } }));

/** One effect that can be counted, and a result that differs every time it really runs. */
const pay = (key: string, request: unknown = { amount: 5 }, ttlSeconds?: number) =>
  inA((scope) =>
    runOnce(scope, { scope: 'test.pay', key, request, ttlSeconds }, async () => {
      await writeAudit(scope, { action: 'effect', targetType: 'Test', targetId: key });
      await scope.tx.$queryRaw`select pg_sleep(0.05)::text`;
      return { receipt: randomUUID() };
    }),
  );

describe('runOnce', () => {
  beforeAll(async () => {
    [a, b] = (await newBusinesses(owner, 2)) as [string, string];
  });

  it('has one effect and one result for parallel calls and later repeats', async () => {
    const key = randomUUID();
    const results = await Promise.all([pay(key), pay(key), pay(key), pay(key)]);
    results.push(await pay(key));
    expect(new Set(results.map((result) => result.receipt)).size).toBe(1);
    expect(await effects(key)).toBe(1);
  });

  it('refuses the same key for another request, but ignores the order of fields', async () => {
    const key = randomUUID();
    const first = await pay(key, { amount: 5n, to: 'x' });
    await expect(pay(key, { amount: 6n, to: 'x' })).rejects.toThrow('already used');
    expect(await pay(key, { to: 'x', amount: 5n })).toEqual(first);
    expect(await effects(key)).toBe(1);
  });

  it('runs again when the first call failed, also for a call that was waiting', async () => {
    const key = randomUUID();
    let started = () => {};
    const isRunning = new Promise<void>((resolve) => (started = resolve));
    const failing = inA((scope) =>
      runOnce(scope, { scope: 'test.pay', key, request: { amount: 5 } }, async () => {
        started();
        await scope.tx.$queryRaw`select pg_sleep(0.2)::text`;
        throw new Error('provider is down');
      }),
    );
    const failed = expect(failing).rejects.toThrow('provider is down');
    await isRunning;
    expect(await pay(key)).toHaveProperty('receipt');
    await failed;
    expect(await effects(key)).toBe(1);
  });

  it('forgets an old key', async () => {
    const key = randomUUID();
    const first = await pay(key, 'old', 0);
    expect(await pay(key, 'new')).not.toEqual(first);
    expect(await effects(key)).toBe(2);
  });

  it('keeps the keys of two businesses apart', async () => {
    const operation = { scope: 'test', key: randomUUID(), request: 1 };
    const run = (businessId: string) =>
      db.withTenant({ businessId, actor }, (scope) =>
        runOnce(scope, operation, async () => businessId),
      );
    expect([await run(a), await run(b)]).toEqual([a, b]);
  });
});

describe('outbox', () => {
  beforeAll(async () => {
    // What other files left waiting is theirs. It must not count here, in whatever order they run.
    while ((await db.claimOutboxEvents(100, 60 * 60)).length > 0);
    [a, b] = (await newBusinesses(owner, 2)) as [string, string];
  });

  const add = (businessId = a, idempotencyKey: string = randomUUID()) =>
    db.withTenant({ businessId, actor }, async (scope) => {
      await enqueue(scope, { topic: 'test', payload: { n: 1 }, idempotencyKey });
      const { id } = await scope.tx.outboxEvent.findFirstOrThrow({ where: { idempotencyKey } });
      return id;
    });
  const row = (id: string) =>
    inA(({ tx }) => tx.outboxEvent.findUniqueOrThrow({ where: { id, businessId: a } }));
  /** Ends the wait or the lease of an event of A. */
  const makeDue = (id: string) =>
    inA(
      ({ tx }) => tx.$executeRaw`
        update "OutboxEvent" set "nextAttemptAt" = now() - interval '1 second'
        where "id" = ${id}::uuid`,
    );
  const open = async (id: string) => (await inA((scope) => openEvent(scope, id)))!;

  it('can claim a new event immediately even when the app clock is ahead', async () => {
    vi.setSystemTime(Date.now() + 60_000);
    let id: string;
    try {
      id = await add();
    } finally {
      vi.useRealTimers();
    }
    expect(await db.claimOutboxEvents(1, 60)).toEqual([{ eventId: id, businessId: a }]);
    expect(await inA(async (scope) => completeEvent(scope, (await openEvent(scope, id))!))).toBe(
      true,
    );
  });

  it('keeps an event once, and only when the change is saved', async () => {
    const key = randomUUID();
    const id = await add(a, key);
    expect(await add(a, key)).toBe(id);
    const lost = randomUUID();
    const failing = inA(async (scope) => {
      await enqueue(scope, { topic: 'test', payload: {}, idempotencyKey: lost });
      throw new Error('stop');
    });
    await expect(failing).rejects.toThrow('stop');
    expect(await inA(({ tx }) => tx.outboxEvent.count({ where: { idempotencyKey: lost } }))).toBe(
      0,
    );
    expect(await db.claimOutboxEvents(10, 60)).toEqual([{ eventId: id, businessId: a }]);
    expect(await inA(async (scope) => completeEvent(scope, (await openEvent(scope, id))!))).toBe(
      true,
    );
    expect((await row(id)).status).toBe('done');
  });

  it('gives each event to one of many parallel workers, with its business and nothing else', async () => {
    const wanted = new Map<string, string>();
    for (let i = 0; i < 12; i++) {
      const businessId = i % 2 ? a : b;
      wanted.set(await add(businessId), businessId);
    }
    const claims = await Promise.all(Array.from({ length: 5 }, () => db.claimOutboxEvents(4, 60)));
    const claimed = claims.flat();
    expect(claimed).toHaveLength(12);
    expect(new Map(claimed.map((c) => [c.eventId, c.businessId]))).toEqual(wanted);
    expect(Object.keys(claimed[0]!)).toEqual(['eventId', 'businessId']);
    expect(await db.claimOutboxEvents(10, 60)).toEqual([]);
  });

  it('does not wait for a row that another worker holds', async () => {
    const [held, free] = [await add(), await add()];
    const app = await connect('app');
    try {
      await app.query('begin');
      const first = await app.query('select "eventId" from claim_outbox_events(1, 60, null, null)');
      expect(first.rows).toEqual([{ eventId: held }]);
      expect(await db.claimOutboxEvents(10, 60)).toEqual([{ eventId: free, businessId: a }]);
      await app.query('commit');
    } finally {
      await app.end();
    }
  });

  it('gives the event of a dead worker to another, and refuses the late answer', async () => {
    const id = await add();
    await db.claimOutboxEvents(1, 60);
    const late = await open(id);
    expect(await db.claimOutboxEvents(1, 60)).toEqual([]);
    await makeDue(id);
    expect(await db.claimOutboxEvents(1, 60)).toEqual([{ eventId: id, businessId: a }]);
    const current = await open(id);
    expect(await inA((scope) => completeEvent(scope, late))).toBe(false);
    expect(await inA((scope) => failEvent(scope, late, 'late'))).toBe(false);
    expect(await inA((scope) => completeEvent(scope, current))).toBe(true);
    expect(await inA((scope) => openEvent(scope, id))).toBeNull();
  });

  it('waits before the next attempt and gives up after the last one', async () => {
    const id = await add();
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      expect(await db.claimOutboxEvents(1, 60)).toHaveLength(1);
      const event = await open(id);
      expect(event.attempts).toBe(attempt);
      expect(await inA((scope) => failEvent(scope, event, 'no answer'))).toBe(true);
      expect(await db.claimOutboxEvents(1, 60)).toEqual([]);
      if (attempt < MAX_ATTEMPTS) await makeDue(id);
    }
    expect(await row(id)).toMatchObject({ status: 'dead', lastError: 'no answer' });
  });

  it('stops an event that kills its worker every time', async () => {
    const id = await add();
    for (let attempt = 0; attempt <= MAX_ATTEMPTS; attempt++) {
      expect(await db.claimOutboxEvents(1, 60)).toHaveLength(1);
      await makeDue(id);
    }
    expect(await inA((scope) => openEvent(scope, id))).toBeNull();
    expect((await row(id)).status).toBe('dead');
    expect(await db.claimOutboxEvents(1, 60)).toEqual([]);
  });
});

it('writeAudit records the actor and hides secrets', async () => {
  const [businessId] = await newBusinesses(owner, 1);
  const agent = { type: 'agent', id: 'sales-1' } as const;
  const rows = await db.withTenant({ businessId: businessId!, actor: agent }, async (scope) => {
    await writeAudit(scope, {
      action: 'contact.update',
      targetType: 'Contact',
      targetId: '7',
      before: { name: 'Sara', apiKey: 'top' },
      after: { name: 'سارا', amount: 5n },
    });
    return scope.tx.auditLog.findMany();
  });
  expect(rows).toMatchObject([
    {
      businessId,
      actorType: 'agent',
      actorId: 'sales-1',
      action: 'contact.update',
      before: { name: 'Sara', apiKey: '[redacted]' },
      after: { name: 'سارا', amount: '5' },
    },
  ]);
  expect(Date.now() - rows[0]!.createdAt.getTime()).toBeLessThan(60_000);
});
