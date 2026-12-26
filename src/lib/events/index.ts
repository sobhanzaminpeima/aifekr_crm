import { AsyncLocalStorage } from 'node:async_hooks';
import { z } from 'zod';
import type { ModuleName } from '@/lib/business/modules';
import type { TenantScope } from '@/lib/db';
import { enqueue } from '@/lib/outbox';

/**
 * What happens in a business. A service announces it once, in the transaction of the change;
 * automations and webhooks read the same list. An event holds only ids.
 */
export const EVENT_TYPES = {
  'customer.created': { subject: 'customer', module: null },
  'deal.created': { subject: 'deal', module: null },
  'deal.moved': { subject: 'deal', module: null },
  'deal.won': { subject: 'deal', module: null },
  'deal.lost': { subject: 'deal', module: null },
  'task.done': { subject: 'task', module: null },
  'message.received': { subject: 'conversation', module: null },
  'order.placed': { subject: 'order', module: 'shop' },
  'order.paid': { subject: 'order', module: 'shop' },
  'invoice.issued': { subject: 'invoice', module: 'invoices' },
  'invoice.paid': { subject: 'invoice', module: 'invoices' },
  'invoice.overdue': { subject: 'invoice', module: 'invoices' },
} as const satisfies Record<string, { subject: string; module: ModuleName | null }>;
export type EventType = keyof typeof EVENT_TYPES;
export type SubjectKind = (typeof EVENT_TYPES)[EventType]['subject'];
export const EVENT_NAMES = Object.keys(EVENT_TYPES) as [EventType, ...EventType[]];
export const isEventType = (name: string): name is EventType => Object.hasOwn(EVENT_TYPES, name);

export const HAPPENED_TOPIC = 'event.happened';
export const happened = z.strictObject({
  type: z.enum(EVENT_NAMES),
  id: z.uuid(),
  /** The same subject can have the same event twice, such as a deal that moves again. */
  key: z.string().max(200),
  chain: z.array(z.uuid()).max(20),
});
export type Happened = z.output<typeof happened>;

/** The automations that led to what is written now. Empty for the work of a person. */
const chain = new AsyncLocalStorage<readonly string[]>();
export const inChain = <T>(ids: readonly string[], work: () => Promise<T>): Promise<T> =>
  chain.run(ids, work);

/** Costs one question when nobody listens. `once` tells this event from another of the subject. */
export async function announce(
  s: TenantScope,
  type: EventType,
  id: string,
  once: string | number = '',
): Promise<void> {
  const [found] = await s.tx.$queryRaw<[{ yes: boolean }]>`
    select exists (select from "Automation" where "businessId" = ${s.businessId}::uuid
        and status = 'on' and trigger = ${type} and "deletedAt" is null)
      or exists (select from "WebhookEndpoint" where "businessId" = ${s.businessId}::uuid
        and (enabled or "offReason" = 'failing') and "deletedAt" is null and ${type} = any(events)) as yes`;
  if (!found.yes) return;
  const key = `${type}:${id}:${once}`;
  await enqueue(s, {
    topic: HAPPENED_TOPIC,
    payload: { type, id, key, chain: [...(chain.getStore() ?? [])].slice(-20) },
    idempotencyKey: key,
  });
}
