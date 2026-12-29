import { authorize } from '@/lib/access';
import { z } from 'zod';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { amount, orderLines } from './common';
import { delivery, deliverCore, insertOrder, lockOrder, placeCore, sweepExpired } from './orders';
import { recordOnOrder } from './payments';
import { quote, type Quote } from './quote';
import { recordRefund, returnGoods } from './returns';
import { drawer } from './till';

const revision = z.strictObject({
  shiftId: z.uuid(),
  sale: z.uuid(),
  version: z.int().nonnegative(),
});
const keyOf = (shift: string, sale: string) => 'pos:' + shift + ':' + sale;
export async function editSale(
  s: TenantScope,
  raw: z.input<typeof revision>,
  variantId: string,
  delta: number,
) {
  const { shiftId, sale, version } = revision.parse(raw);
  const { currency, branchId } = await drawer(s, shiftId);
  const { tx, businessId } = s;
  const openKey = keyOf(shiftId, sale);
  const cart = await tx.cart.findFirst({ where: { openKey } });
  if ((cart?.version ?? 0) !== version || cart?.orderId || ![-1, 1].includes(delta))
    throw new AppError('crm.conflict');
  z.uuid().parse(variantId);
  const lines = cart && cart.step !== 'empty' ? orderLines.parse(cart.draft) : [];
  const old = lines.find((l) => l.variantId === variantId);
  if (old) old.quantity += delta;
  else lines.push({ variantId, quantity: delta });
  const draft = lines.filter((l) => l.quantity !== 0);
  if (draft.length) orderLines.parse(draft);
  if (delta > 0) {
    const found = await quote(s, draft, { branchId, shipping: 0n });
    if (found.gone.length || found.lines.some((l) => l.free !== null && l.free < l.quantity))
      throw new AppError('shop.sold_out');
  }
  if (cart)
    await tx.cart.updateMany({
      where: { id: cart.id },
      data: { draft, step: draft.length ? 'held' : 'empty', version: { increment: 1 } },
    });
  else
    await tx.cart.createMany({
      data: [{ businessId, channel: 'pos', openKey, currency, step: 'held', draft, code: shiftId }],
    });
  return draft.length > 0;
}

const payment = revision.extend({ cash: amount, card: amount, transfer: amount, total: amount });
export async function sell(s: TenantScope, raw: z.input<typeof payment>) {
  const input = payment.parse(raw);
  const { shiftId, sale, version, total } = input;
  const desk = await drawer(s, shiftId);
  const { branchId, currency } = desk;
  const saleKey = keyOf(shiftId, sale);
  const { tx } = s;
  const cart = await tx.cart.findFirst({ where: { openKey: saleKey, channel: 'pos' } });
  if (!cart) throw new AppError('not_found');
  if (cart.orderId) {
    // Compare with the original sale, even after a refund or a price change.
    const entries = await tx.tillEntry.findMany({
      where: { shiftId, orderId: cart.orderId, kind: 'sale' },
      select: { method: true, amount: true },
    });
    const paid = new Map(entries.map((e) => [e.method, e.amount]));
    if (
      cart.version !== version + 1 ||
      total !== entries.reduce((sum, e) => sum + e.amount, 0n) ||
      (['cash', 'card', 'transfer'] as const).some(
        (method) => input[method] !== (paid.get(method) ?? 0n),
      )
    )
      throw new AppError('crm.conflict');
    return cart.orderId;
  }
  if (cart.version !== version || cart.step !== 'held') throw new AppError('crm.conflict');
  const lines = orderLines.parse(cart.draft);
  await sweepExpired(
    s,
    lines.map((l) => l.variantId),
  );
  const found = await quote(s, lines, { branchId, shipping: 0n });
  if (total !== found.total || currency !== found.currency)
    throw new AppError('shop.price_changed');
  if (!total || input.cash + input.card + input.transfer !== total)
    throw new AppError('shop.amount');
  const order = await postSale(s, desk, saleKey, found, input);
  await tx.cart.updateMany({
    where: { id: cart.id },
    data: { orderId: order.id, step: 'sold', version: { increment: 1 } },
  });
  return order.id;
}

/** One payment, receipt and stock path for both till modes. Caller holds the checked drawer. */
export async function postSale(
  s: TenantScope,
  desk: Awaited<ReturnType<typeof drawer>>,
  saleKey: string,
  found: Quote,
  input: { cash: bigint; card: bigint; transfer: bigint },
) {
  const {
    branchId,
    ownerId,
    append,
    shift: { id: shiftId },
  } = desk;
  const draft = await insertOrder(
    s,
    { channel: 'pos', saleKey, shiftId, branchId, ownerId, contactId: null },
    delivery.parse({}),
    { ...found, delivery: 'pickup' },
  );
  let order = await placeCore(s, draft, null);
  for (const method of ['cash', 'card', 'transfer'] as const) {
    const amount = input[method];
    if (!amount) continue;
    const reference = order.id + ':' + method;
    await recordOnOrder(s, order, order.version, {
      provider: 'hand',
      method,
      amount,
      reference,
      receipt: '',
    });
    await append('sale', method, amount, reference, order.id);
    order = await lockOrder(s, order.id);
  }
  if (order.status !== 'confirmed') throw new AppError('shop.sold_out');
  await deliverCore(s, order);
  return order;
}

const back = z.strictObject({
  shiftId: z.uuid(),
  id: z.uuid(),
  version: z.int().positive(),
  nonce: z.uuid(),
  lineId: z.uuid(),
  quantity: z.int().positive(),
  reason: z.string(),
  method: z.enum(['cash', 'card', 'transfer']),
  restock: z.boolean(),
});
/** Keep the normal return and refund grants, also for a return during a later shift. */
export async function returnSale(s: TenantScope, raw: z.input<typeof back>) {
  const { shiftId, id, version, nonce, lineId, quantity, reason, method, restock } =
    back.parse(raw);
  const { append, branchId, currency, cash } = await drawer(s, shiftId);
  await authorize(s, 'order.cancel');
  await authorize(s, 'payment.refund');
  const order = await lockOrder(s, id);
  if (order.branchId !== branchId || order.channel !== 'pos' || order.currency !== currency)
    throw new AppError('not_found');
  const key = 'back:' + nonce;
  if (await s.tx.tillEntry.count({ where: { key, shiftId, orderId: id } })) return;
  if (order.version !== version) throw new AppError('crm.conflict');
  const returnId = await returnGoods(s, {
    id,
    version,
    nonce,
    reason,
    restock,
    lines: [{ lineId, quantity }],
  });
  const { amount } = await s.tx.orderReturn.findFirstOrThrow({ where: { id: returnId } });
  if (amount) {
    if (method === 'cash' && amount > (await cash())) throw new AppError('shop.amount');
    await recordRefund(s, { id, version: version + 1, nonce, amount, method, note: reason });
    await append('return', method, -amount, key, id);
  }
}
