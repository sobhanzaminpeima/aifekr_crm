import { spawnSync } from 'node:child_process';
import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '@/lib/db/database';
import { retryDeadEvent } from '@/lib/outbox/dead';
import { actor, connect, newBusinesses, setTenant, testDatabase, urls } from '../support/database';
import { addEvent, emptyOutbox, readEvent } from '../support/worker';

let owner: Client;
let db: Database;
let a: string;
let b: string;
let c: string;

beforeAll(async () => {
  owner = await connect('owner');
  db = testDatabase();
});
beforeEach(async () => {
  await emptyOutbox(owner);
  [a, b, c] = (await newBusinesses(owner, 3)) as [string, string, string];
});
afterAll(async () => {
  await emptyOutbox(owner);
  await db?.close();
  await owner?.end();
});

/** Rows as they are after some time. `age` is how long ago they became due, ended or died. */
async function addMany(businessId: string, count: number, status: string, age: string) {
  await owner.query('begin');
  await setTenant(owner, businessId);
  await owner.query(
    `insert into "OutboxEvent" ("businessId", "topic", "payload", "idempotencyKey", "status",
                                "attempts", "lastError", "nextAttemptAt")
     select $1, 'test', '{}', gen_random_uuid(), $3::"OutboxStatus", 3, 'reason', now() - $4::interval
     from generate_series(1, $2)`,
    [businessId, count, status, age],
  );
  await owner.query('commit');
}
const countIn = (businessId: string) =>
  db.withTenant({ businessId, actor }, ({ tx }) => tx.outboxEvent.count());

describe('turns between businesses', () => {
  it('thousands of old events of one business do not keep the others waiting', async () => {
    await addMany(a, 5000, 'pending', '1 hour');
    await addMany(b, 1, 'pending', '1 second');
    await addMany(c, 1, 'pending', '1 second');
    const first = await db.claimOutboxEvents(3, 60);
    expect(first.map((event) => event.businessId).toSorted()).toEqual([a, b, c].toSorted());

    // With events in work, A waits for its next turn: the new events of B and C go first.
    await addMany(b, 1, 'pending', '1 second');
    await addMany(c, 1, 'pending', '1 second');
    await db.claimOutboxEvents(1, 60);
    const rest = await db.claimOutboxEvents(3, 60);
    expect(new Set(rest.map((event) => event.businessId)).size).toBeGreaterThan(1);
    // Alone, A gets all the places.
    expect(await db.claimOutboxEvents(50, 60)).toHaveLength(50);
  });

  it('with one place, a small business is served soon', async () => {
    await addMany(a, 1000, 'pending', '1 hour');
    await addMany(b, 1, 'pending', '1 second');
    // A already has one event in work, so the turn is certain and not luck.
    let claimed = await db.claimOutboxEvents(1, 60);
    if (claimed[0]!.businessId === a) claimed = await db.claimOutboxEvents(1, 60);
    expect(claimed[0]!.businessId).toBe(b);
  });

  it('claims only the wanted topics', async () => {
    const [one, two] = [await addEvent(db, a, 'one'), await addEvent(db, a, 'two')];
    const ids = async (topics: { only?: string[]; except?: string[] }) =>
      (await db.claimOutboxEvents(10, 60, topics)).map((event) => event.eventId);
    expect(await ids({ only: ['three'] })).toEqual([]);
    expect(await ids({ only: ['two'] })).toEqual([two.eventId]);
    expect(await ids({ except: ['two'] })).toEqual([one.eventId]);
  });
});

describe('dead events', () => {
  it('are counted over all businesses, and show only ids', async () => {
    await addMany(a, 3, 'dead', '2 days');
    await addMany(b, 1, 'dead', '3 days');
    await addMany(c, 1, 'done', '3 days');
    const { total, events } = await db.deadOutboxEvents(2);
    expect(total).toBe(4);
    expect(events.map((event) => event.businessId)).toEqual([b, a]);
    expect(Object.keys(events[0]!)).toEqual(['eventId', 'businessId']);
  });

  it('get all attempts again, once, with an entry in the audit log', async () => {
    await addMany(a, 1, 'dead', '1 day');
    const id = (await db.deadOutboxEvents(1)).events[0]!.eventId;
    const person = { type: 'support', id: 'operator' } as const;
    const retry = (businessId: string) =>
      db.withTenant({ businessId, actor: person }, (scope) => retryDeadEvent(scope, id));
    expect(await retry(b)).toBe(false);
    expect((await Promise.all([retry(a), retry(a)])).toSorted()).toEqual([false, true]);
    expect(await readEvent(db, a, id)).toMatchObject({ status: 'pending', attempts: 0 });
    const audit = await db.withTenant({ businessId: a, actor }, ({ tx }) =>
      tx.auditLog.findMany({ where: { targetId: id } }),
    );
    expect(audit).toMatchObject([
      {
        action: 'outbox_event.retry',
        actorType: 'support',
        actorId: 'operator',
        before: { status: 'dead', lastError: 'reason' },
      },
    ]);
  });

  it('the command line tool lists and retries them', async () => {
    await addMany(a, 2, 'dead', '1 day');
    await addMany(b, 1, 'dead', '1 day');
    const run = (...args: string[]) =>
      spawnSync(process.execPath, ['--import', 'tsx', 'tools/dead-events.ts', ...args], {
        encoding: 'utf8',
        env: { ...process.env, CRM_DATABASE_URL: urls.app },
      });
    const list = run();
    expect(list.stdout).toContain('Dead events: 3');
    expect(list.stdout).toContain('reason');
    expect(run('retry', 'all').stdout).toContain('will be tried again: 3');
    expect((await db.deadOutboxEvents(1)).total).toBe(0);
    expect(run('retry', 'all').status).toBe(1);

    // After a restore: nothing that was held back goes out with the others.
    await addMany(a, 2, 'dead', '1 day');
    await addMany(b, 1, 'dead', '1 day');
    await db.withTenant({ businessId: a, actor }, ({ tx }) =>
      tx.outboxEvent.updateMany({ where: { status: 'dead' }, data: { lastError: 'restored' } }),
    );
    expect(run('retry', 'all').stdout).toContain('will be tried again: 1');
    const [held] = (await db.deadOutboxEvents(5)).events;
    expect(run('retry', held!.eventId).stdout).toContain('will be tried again: 1');
    expect(run('close', 'restored').stdout).toContain('are closed: 1');
    expect((await db.deadOutboxEvents(1)).total).toBe(0);
  });
});

describe('clean-up', () => {
  it('removes old finished events in batches, and no others', async () => {
    await addMany(a, 3, 'done', '8 days');
    await addMany(b, 2, 'done', '8 days');
    await addMany(b, 1, 'done', '6 days');
    await addMany(c, 1, 'dead', '80 days');
    await addMany(c, 1, 'pending', '80 days');
    expect(await db.deleteFinishedOutboxEvents(4)).toBe(4);
    expect(await db.deleteFinishedOutboxEvents(4)).toBe(1);
    expect(await db.deleteFinishedOutboxEvents(4)).toBe(0);
    expect(await Promise.all([a, b, c].map(countIn))).toEqual([0, 1, 2]);
  });

  it('removes expired idempotency keys, and no valid ones', async () => {
    while ((await db.deleteExpiredIdempotencyKeys(1000)) > 0);
    for (const [businessId, age] of [
      [a, '2 hours'],
      [b, '2 hours'],
      [b, '10 minutes'],
      [b, '-1 day'],
    ]) {
      await owner.query('begin');
      await setTenant(owner, businessId!);
      await owner.query(
        `insert into "IdempotencyKey" ("businessId", "scope", "key", "requestHash", "expiresAt")
         values ($1, 'test', gen_random_uuid(), 'hash', now() - $2::interval)`,
        [businessId, age],
      );
      await owner.query('commit');
    }
    expect(await db.deleteExpiredIdempotencyKeys(1)).toBe(1);
    expect(await db.deleteExpiredIdempotencyKeys(10)).toBe(1);
    expect(await db.deleteExpiredIdempotencyKeys(10)).toBe(0);
    const left = await db.withTenant({ businessId: b, actor }, ({ tx }) =>
      tx.idempotencyKey.count(),
    );
    expect(left).toBe(2);
  });
});
