import { z } from 'zod';
import { onlineProvider } from '@/lib/payment';
import { PRODUCT_IMPORT_TOPIC, productImportPage } from '@/lib/shop/import';
import { EXPIRE_TOPIC } from '@/lib/shop/orders';
import { endWaiting } from '@/lib/shop/payments';
import { defineEvent } from './define-event';

/** The time to pay is over: the bank is asked once more, then the pieces are free again. */
export const expireEvent = defineEvent({
  topic: EXPIRE_TOPIC,
  queue: 'orders',
  payload: z.strictObject({ id: z.uuid() }),
  async handle({ payload }, { inTenant }) {
    await endWaiting(inTenant, onlineProvider(inTenant), payload.id);
  },
});

/** A file with goods, page by page. */
export const productImportEvent = defineEvent({
  topic: PRODUCT_IMPORT_TOPIC,
  queue: 'imports',
  payload: z.strictObject({ id: z.uuid() }),
  async handle({ payload }, { inTenant, signal }) {
    for (;;) {
      signal.throwIfAborted();
      if (await inTenant((scope) => productImportPage(scope, payload.id))) return;
    }
  },
});
