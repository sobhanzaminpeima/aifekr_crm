import { randomUUID } from 'node:crypto';
import { connect as openSocket, createServer, type Socket } from 'node:net';
import type { AddressInfo } from 'node:net';
import { Redis } from 'ioredis';
import type { Client } from 'pg';
import { z } from 'zod';
import type { Database } from '@/lib/db';
import { parseEnv } from '@/lib/env';
import { createLogger } from '@/lib/log';
import { enqueue } from '@/lib/outbox';
import { defineEvent, type EventHandler } from '@/worker/events';
import type { QueueName } from '@/worker/queues';
import { actor } from './database';

export const redisUrl = parseEnv(process.env).CRM_REDIS_URL;
export const newPrefix = () => `crm-test-${randomUUID()}`;

export async function removeKeys(prefix: string) {
  const redis = new Redis(redisUrl);
  try {
    const keys = await redis.keys(`${prefix}:*`);
    if (keys.length > 0) await redis.del(keys);
  } finally {
    redis.disconnect();
  }
}

type LogLine = Record<string, unknown> & { level: string; msg: string };

/** A logger that keeps its lines, to look at them. */
export function memoryLog() {
  const lines: LogLine[] = [];
  const log = createLogger('debug', { write: (line) => void lines.push(JSON.parse(line)) });
  return { log, lines };
}

/** An event handler for tests. The payload is an id, as in real events. */
export const testEvent = (
  topic: string,
  handle: (id: string, tools: Parameters<EventHandler['run']>[1], key: string) => Promise<void>,
  queue: QueueName = 'messages',
) =>
  defineEvent({
    topic,
    queue,
    payload: z.strictObject({ id: z.uuid() }),
    handle: ({ payload, idempotencyKey }, tools) => handle(payload.id, tools, idempotencyKey),
  });

/** Saves an event and returns its id in the outbox and the id in its payload. */
export const addEvent = (db: Database, businessId: string, topic: string, payload?: object) =>
  db.withTenant({ businessId, actor }, async (scope) => {
    const id = randomUUID();
    await enqueue(scope, { topic, payload: payload ?? { id }, idempotencyKey: id });
    const saved = await scope.tx.outboxEvent.findFirstOrThrow({ where: { idempotencyKey: id } });
    return { eventId: saved.id, id };
  });

export const readEvent = (db: Database, businessId: string, eventId: string) =>
  db.withTenant({ businessId, actor }, ({ tx }) =>
    tx.outboxEvent.findUniqueOrThrow({ where: { id: eventId } }),
  );

/** Ends the wait before the next attempt, or the lease of a dead worker. */
export const makeDue = (
  db: Database,
  businessId: string,
  eventId: string,
  attempts: number,
  status: 'pending' | 'processing' = 'pending',
) =>
  db.withTenant(
    { businessId, actor },
    ({ tx }) => tx.$executeRaw`
      update "OutboxEvent" set "nextAttemptAt" = now() - interval '1 second'
      where "id" = ${eventId}::uuid
        and status = ${status}::"OutboxStatus" and attempts = ${attempts}::int`,
  );

/** TRUNCATE is the only way to empty a table of all businesses: row-level security binds DELETE. */
export const emptyOutbox = (owner: Client) => owner.query('truncate "OutboxEvent"');

/** Stands between a program and a service, and can cut the line and join it again. */
export async function startProxy(target: string) {
  const url = new URL(target);
  const [hostname, port] = [url.hostname, Number(url.port)];
  const sockets = new Set<Socket>();
  let cut = false;
  const server = createServer((near) => {
    if (cut) return void near.destroy();
    const far = openSocket(port, hostname);
    for (const [socket, other] of [
      [near, far],
      [far, near],
    ] as const) {
      sockets.add(socket);
      socket.on('error', () => {});
      socket.on('close', () => {
        sockets.delete(socket);
        other.destroy();
      });
      socket.pipe(other);
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  url.port = String((server.address() as AddressInfo).port);
  url.hostname = '127.0.0.1';
  const cutLine = () => {
    cut = true;
    for (const socket of sockets) socket.destroy();
  };
  return {
    url: url.href,
    cutLine,
    join: () => (cut = false),
    close: async () => {
      cutLine();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
