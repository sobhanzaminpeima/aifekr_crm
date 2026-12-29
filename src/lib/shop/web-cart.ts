import { z } from 'zod';
import { hashToken, isToken } from '@/lib/accounts/token';
import { lockBusiness } from '@/lib/business/lock';
import { parsePhone } from '@/lib/phone';
import { afterInactivity, scheduleCart, stopped } from './cart-reminders';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { payWay } from '@/lib/payment';
import { cartLines, MAX_LINES, MAX_PIECES } from './cart';
import { buyerVariant } from './buyer';
import { confirmCore, delivery, insertOrder, placeCore, sweepExpired } from './orders';
import { quote } from './quote';
import { openPayment } from './payments';
import { shopSetting } from './setting';
import { storefront, type Address } from './store';

export async function visit(s: TenantScope, where: Address, token: string) {
  if (!isToken(token) || s.actor.type !== 'system' || s.actor.id !== 'store')
    throw new AppError('not_found');
  const shop = await storefront(s, where);
  const key = { tokenHash: hashToken(token), channel: 'store' };
  const cart = await s.tx.cart.findFirst({ where: key });
  return { shop, key, cart };
}
export async function basket(s: TenantScope, cartId: string, branchId: string, route: string) {
  const lines = await cartLines(s, cartId);
  return quote(s, lines, { branchId, shipping: { route } });
}
export async function adjust(
  s: TenantScope,
  address: Address,
  token: string,
  variantId: string,
  delta: number,
  version: number,
) {
  await lockBusiness(s);
  const { cart, key, shop } = await visit(s, address, token);
  if (cart?.orderId || (cart?.version ?? 0) !== version || ![1, -1].includes(delta))
    throw new AppError('crm.conflict');
  const { tx, businessId } = s;
  const { currency } = await shopSetting(s);
  const id = cart?.id ?? (await tx.cart.create({ data: { businessId, currency, ...key } })).id;
  const lines = await cartLines(s, id);
  const old = lines.find((l) => l.variantId === variantId);
  const quantity = (old?.quantity ?? 0) + delta;
  if (quantity < 0 || quantity > MAX_PIECES || (!old && lines.length >= MAX_LINES))
    throw new AppError('shop.invalid');
  const item = await buyerVariant(s, z.uuid().parse(variantId), shop.branch.id);
  if (delta > 0 && (!item || (item.variant.free !== null && item.variant.free < quantity)))
    throw new AppError('shop.sold_out');
  if (old) {
    if (!quantity) await tx.cartLine.deleteMany({ where: { id: old.id } });
    else await tx.cartLine.updateMany({ where: { id: old.id }, data: { quantity } });
  } else if (item)
    await tx.cartLine.createMany({
      data: [{ businessId, cartId: id, variantId, quantity, seenPrice: item.variant.price }],
    });
  const empty = quantity === 0 && lines.length === 1;
  const due =
    !empty && cart?.consentedAt && cart.phone && !cart.reminded
      ? afterInactivity(await databaseNow(tx))
      : null;
  await tx.cart.updateMany({
    where: { id },
    data: { ...(empty ? { ...stopped, draft: {} } : { remindAt: due }), version: { increment: 1 } },
  });
  if (due) await scheduleCart(s, id, version + 1, due);
}
export const choice = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('stop') }),
  z.strictObject({
    mode: z.literal('start'),
    consent: z.literal('yes'),
    phone: z.string().max(40),
  }),
]);
export async function reminderChoice(
  s: TenantScope,
  address: Address,
  token: string,
  version: number,
  raw: z.input<typeof choice>,
) {
  const input = choice.parse(raw);
  await lockBusiness(s);
  const { cart } = await visit(s, address, token);
  if (!cart || cart.orderId) throw new AppError('not_found');
  const where = { id: cart.id };
  if (input.mode === 'stop') {
    if (cart.consentedAt)
      await s.tx.cart.updateMany({ where, data: { ...stopped, version: { increment: 1 } } });
    return;
  }
  if (
    cart.version !== version ||
    cart.reminded ||
    cart.consentedAt ||
    !(await s.tx.cartLine.count({ where: { cartId: cart.id } }))
  )
    throw new AppError('crm.conflict');
  const phone = parsePhone(input.phone);
  if (!phone.ok || phone.kind !== 'mobile') throw new AppError('shop.invalid');
  const consentedAt = await databaseNow(s.tx);
  const remindAt = afterInactivity(consentedAt);
  await s.tx.cart.updateMany({
    where,
    data: { phone: phone.e164, consentedAt, remindAt, version: { increment: 1 } },
  });
  await scheduleCart(s, cart.id, version + 1, remindAt);
}
const purchase = z.object({
  version: z.int(),
  route: z.union([z.literal('pickup'), z.uuid()]),
  total: z.bigint(),
  recipient: delivery,
});
export async function checkout(
  s: TenantScope,
  address: Address,
  token: string,
  input: z.input<typeof purchase>,
) {
  await lockBusiness(s);
  const { cart, shop } = await visit(s, address, token);
  if (!cart) throw new AppError('shop.empty');
  if (cart.orderId) return { id: cart.orderId, payment: null };
  const { version, route, total, recipient } = purchase.parse(input);
  if (
    !recipient.phone ||
    !recipient.name ||
    (route !== 'pickup' && !recipient.address) ||
    version !== cart.version
  )
    throw new AppError('shop.invalid');
  const { tx } = s;
  const branchId = shop.branch.id;
  await sweepExpired(
    s,
    (await cartLines(s, cart.id)).map((l) => l.variantId),
  );
  const view = await basket(s, cart.id, branchId, route);
  if (view.total !== total || view.currency !== cart.currency)
    throw new AppError('shop.price_changed');
  const owner = await tx.membership.findFirstOrThrow({
    where: { role: 'owner', status: 'active' },
    select: { userId: true },
  });
  if ((await payWay(s)) !== 'test') throw new AppError('shop.invalid');
  const draft = await insertOrder(
    s,
    { channel: 'store', branchId, ownerId: owner.userId, contactId: null },
    recipient,
    view,
  );
  const order = await placeCore(s, draft, (await shopSetting(s)).holdMinutes);
  await tx.cart.updateMany({
    where: { id: cart.id },
    data: { ...stopped, draft: {}, orderId: order.id, version: { increment: 1 } },
  });
  if (order.total === 0n) await confirmCore(s, order, false);
  const payment = order.total > 0n ? (await openPayment(s, order, 'test')).token : null;
  return { id: order.id, payment };
}
export async function receipt(s: TenantScope, address: Address, token: string) {
  const { cart } = await visit(s, address, token);
  if (!cart?.orderId) return null;
  const order = await s.tx.order.findFirst({
    where: { id: cart.orderId, channel: 'store' },
    select: {
      number: true,
      status: true,
      total: true,
      currency: true,
      trackingCode: true,
      shipmentCode: true,
      rowsParcel_order: { select: { state: true } },
    },
  });
  return order && { ...order, receiptVersion: cart.version };
}
