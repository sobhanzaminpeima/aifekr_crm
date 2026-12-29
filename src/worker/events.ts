import { z } from 'zod';
import { IMPORT_TOPIC, importPage } from '@/lib/crm/import-service';
import { REPORT, reportInput, morning } from '@/lib/team/lead';
import { careEvent, dailyEvent, exportEvent } from './daily';
import { defineEvent, type EventHandler } from './define-event';
import { automationEvent, happenedEvent, webhookEvent } from './happened';
import {
  cartReminderEvent,
  expireEvent,
  ownPaymentEvent,
  paymentCheckEvent,
  productImportEvent,
  taxEvent,
} from './shop';

export { defineEvent, type EventHandler, type EventInput, type EventTools } from './define-event';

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
    queue: 'imports',
    payload: z.strictObject({ id: z.uuid() }),
    async handle({ payload }, { inTenant, signal }) {
      for (;;) {
        signal.throwIfAborted();
        if (await inTenant((scope) => importPage(scope, payload.id))) return;
      }
    },
  }),
  dailyEvent,
  careEvent,
  exportEvent,
  cartReminderEvent,
  expireEvent,
  paymentCheckEvent,
  ownPaymentEvent,
  productImportEvent,
  taxEvent,
  happenedEvent,
  automationEvent,
  webhookEvent,
];
