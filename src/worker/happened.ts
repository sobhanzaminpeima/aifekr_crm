import { z } from 'zod';
import { deliver, DELIVERY_TOPIC, planDeliveries } from '@/lib/api/webhooks';
import { runOn, RUN_TOPIC, startRuns } from '@/lib/automation';
import { HAPPENED_TOPIC, happened } from '@/lib/events';
import { defineEvent } from './define-event';

/** Something happened in a business: whoever waits for it begins. */
export const happenedEvent = defineEvent({
  topic: HAPPENED_TOPIC,
  queue: 'agents',
  payload: happened,
  async handle({ payload }, { inTenant }) {
    await inTenant((s) => startRuns(s, payload));
    await inTenant((s) => planDeliveries(s, payload));
  },
});

export const automationEvent = defineEvent({
  topic: RUN_TOPIC,
  queue: 'agents',
  payload: z.strictObject({ id: z.uuid() }),
  handle: ({ payload }, { inTenant }) => runOn(inTenant, payload.id),
});

export const webhookEvent = defineEvent({
  topic: DELIVERY_TOPIC,
  queue: 'webhooks',
  payload: z.strictObject({ id: z.uuid() }),
  handle: ({ payload }, { inTenant, signal }) => deliver(inTenant, payload.id, signal),
});
