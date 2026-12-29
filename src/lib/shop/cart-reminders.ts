import { z } from 'zod';
import { lockBusiness } from '@/lib/business/lock';
import { modulesOn } from '@/lib/business/modules';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { enqueue } from '@/lib/outbox';
import { quietOver, outreachSettings } from '@/lib/outreach/policy';
import { settingsOf } from '@/lib/outreach/settings';
import { zoneOf } from '@/lib/pilot/journeys';
import { shop } from '@/messages/fa/shop-pages';

export const CART_REMINDER = 'cart.reminder';
export const reminderInput = z.strictObject({ id: z.uuid(), version: z.int().positive() });
export const stopped = { phone: null, consentedAt: null, remindAt: null };
export const afterInactivity = (now: Date) => new Date(now.getTime() + 2 * 3600000);

/** The cart revision invalidates older jobs, including after a clock adjustment. */
export async function scheduleCart(s: TenantScope, id: string, version: number, due: Date) {
  await enqueue(
    s,
    { topic: CART_REMINDER, payload: { id, version }, idempotencyKey: id + ':' + version },
    due,
  );
}

/** One simulated notification in the buyer's cart, never a call to a messaging provider. */
export async function remindCart(s: TenantScope, input: z.input<typeof reminderInput>) {
  if (s.actor.type !== 'system' || s.actor.id !== 'worker') throw new AppError('access.denied');
  const { id, version } = reminderInput.parse(input);
  await lockBusiness(s);
  const { tx } = s;
  const cart = await tx.cart.findFirst({
    where: { id, version, channel: 'store', orderId: null, reminded: 0, tokenHash: { not: null } },
    select: {
      phone: true,
      consentedAt: true,
      remindAt: true,
      lines: { select: { id: true }, take: 1 },
    },
  });
  if (!cart?.phone || !cart.consentedAt || !cart.remindAt) return;
  const enabled = await tx.store.findFirst({
    where: { enabled: true, business: { status: 'active' } },
    select: { id: true },
  });
  const where = { id, version };
  if (!enabled || !cart.lines.length || !(await modulesOn(s)).has('shop')) {
    await tx.cart.updateMany({ where, data: { ...stopped, version: { increment: 1 } } });
    return;
  }
  const { zone } = await zoneOf(s);
  const settings = await settingsOf(s, 'followup');
  const now = await databaseNow(tx);
  const later =
    now < cart.remindAt
      ? cart.remindAt
      : (quietOver(now, outreachSettings.parse({}), zone) ?? quietOver(now, settings, zone));
  if (later) {
    await tx.cart.updateMany({ where, data: { remindAt: later, version: { increment: 1 } } });
    await scheduleCart(s, id, version + 1, later);
    return;
  }
  await tx.cart.updateMany({
    where,
    data: {
      ...stopped,
      reminded: { increment: 1 },
      draft: { reminder: shop.web.reminderMessage },
      version: { increment: 1 },
    },
  });
}
