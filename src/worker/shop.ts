import { z } from 'zod';
import { ownBank } from '@/lib/billing/bank';
import { OWN_CHECK_TOPIC, recheck } from '@/lib/billing/pay';
import { sendTax, TAX_TOPIC } from '@/lib/invoices/tax';
import { onlineProvider } from '@/lib/payment';
import { PRODUCT_IMPORT_TOPIC, productImportPage } from '@/lib/shop/import';
import { CART_REMINDER, remindCart, reminderInput } from '@/lib/shop/cart-reminders';
import { EXPIRE_TOPIC } from '@/lib/shop/orders';
import { CHECK_TOPIC, endWaiting, reconcile } from '@/lib/shop/payments';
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

/** Somebody went to the bank and did not come back: our server asks how it ended. */
export const paymentCheckEvent = defineEvent({
  topic: CHECK_TOPIC,
  queue: 'orders',
  payload: z.strictObject({ id: z.uuid(), round: z.int().min(0).max(20) }),
  async handle({ payload }, { inTenant }) {
    await reconcile(inTenant, onlineProvider(inTenant), payload.id, payload.round);
  },
});

/** The queue of the tax system. Without the switch it only ends the event. */
export const taxEvent = defineEvent({
  topic: TAX_TOPIC,
  queue: 'orders',
  payload: z.strictObject({ id: z.uuid() }),
  handle: ({ payload }, { inTenant }) => sendTax(inTenant, payload.id),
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

/** A business went to the bank to pay us and did not come back. */
export const ownPaymentEvent = defineEvent({
  topic: OWN_CHECK_TOPIC,
  queue: 'orders',
  payload: z.strictObject({ id: z.uuid(), round: z.int().min(0).max(20) }),
  async handle({ payload }, { inTenant }) {
    await recheck(inTenant, ownBank(inTenant), payload.id, payload.round);
  },
});

export const cartReminderEvent = defineEvent({
  topic: CART_REMINDER,
  queue: 'orders',
  payload: reminderInput,
  handle: ({ payload }, { inTenant }) => inTenant((s) => remindCart(s, payload)),
});
