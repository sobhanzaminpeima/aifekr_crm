import { REPORT, reportInput, morning } from '@/lib/team/lead';
import { IMPORT_TOPIC, importPage } from '@/lib/crm/import-service';
import { z } from 'zod';
import type { TenantScope } from '@/lib/db';
import type { ClaimedEvent } from '@/lib/outbox';
import type { QueueName } from './queues';

/** What a handler can use. It has no database client, only a way into the event's own business. */
export type EventTools = {
  businessId: string;
  /** One transaction in this business. Do not call outside services in it: it must be short. */
  inTenant: <T>(fn: (scope: TenantScope) => Promise<T>) => Promise<T>;
  /** Ends when the time of the queue is over or the worker must stop. Give it to fetch(). */
  signal: AbortSignal;
};

export type EventInput<Payload> = {
  payload: Payload;
  /**
   * An event can arrive more than once, for example when a worker dies between the work and its
   * report. Use this key for runOnce() and give it to outside services, so the effect happens once.
   */
  idempotencyKey: string;
};

export type EventHandler = {
  topic: string;
  queue: QueueName;
  run: (event: ClaimedEvent, tools: EventTools) => Promise<void>;
};

/** `payload` should hold ids, not names, phone numbers or texts. The handler reads the rest. */
export function defineEvent<Schema extends z.ZodObject>(definition: {
  topic: string;
  queue: QueueName;
  payload: Schema;
  handle: (event: EventInput<z.output<Schema>>, tools: EventTools) => Promise<void>;
}): EventHandler {
  const { topic, queue, payload: schema, handle } = definition;
  return {
    topic,
    queue,
    run: async (event, tools) => {
      const payload = schema.parse(event.payload);
      await handle({ payload, idempotencyKey: event.idempotencyKey }, tools);
    },
  };
}

/** Every event this worker knows. The stage that writes the first event adds its handler here. */
export const EVENTS: EventHandler[] = [
  defineEvent({
    topic: REPORT,
    queue: 'reports',
    payload: reportInput,
    async handle({ payload }, { inTenant }) {
      await inTenant((s) => morning(s, payload));
    },
  }),
  defineEvent({
    topic: IMPORT_TOPIC,
    queue: 'reports',
    payload: z.strictObject({ id: z.uuid() }),
    async handle({ payload }, { inTenant, signal }) {
      for (;;) {
        signal.throwIfAborted();
        if (await inTenant((scope) => importPage(scope, payload.id))) return;
      }
    },
  }),
];
