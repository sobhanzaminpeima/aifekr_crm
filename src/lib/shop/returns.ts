import { z } from 'zod';
import { onlyAllowed } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { audited, begin, currencyOf, line, price } from './common';
import { findWarehouse } from './branches';
import { tellBuyer } from './notices';
import { addEvent, lockOrder, type Row } from './orders';
import { returnValue } from './pricing';
import { byVariant, moveStock } from './stock';

const revision = { id: z.uuid(), version: z.int().positive() };
const returning = z.strictObject({
  ...revision,
  /** One for each time that somebody presses the button. A repeat changes nothing. */
  nonce: z.uuid(),
  reason: line(200),
  /** Can the pieces be sold again? Broken ones do not go back to the stock. */
  restock: z.boolean(),
  lines: z
    .array(z.strictObject({ lineId: z.uuid(), quantity: z.int().min(1).max(999) }))
    .min(1)
    .max(100)
    .refine((all) => new Set(all.map(({ lineId }) => lineId)).size === all.length),
});
/** Goods that were sent and came back. It says what they were worth; the money is a second step. */
export async function returnGoods(scope: TenantScope, raw: z.input<typeof returning>) {
  const { grant } = await begin(scope, 'order.cancel');
  const { id, version, nonce, reason, restock, lines } = returning.parse(raw);
  const { tx, businessId, actor } = scope;
  const order = onlyAllowed(grant, await lockOrder(scope, id));
  const same = await tx.orderReturn.findFirst({ where: { orderId: id, key: nonce } });
  if (same) return same.id;
  if (order.version !== version) throw new AppError('crm.conflict');
  if (!['sent', 'delivered'].includes(order.status)) throw new AppError('shop.not_sent');
  const currency = currencyOf(order.currency);
  const known = new Map(
    (
      await tx.orderLine.findMany({
        where: { orderId: id },
        include: { holds: { where: { state: 'taken' }, select: { warehouseId: true } } },
      })
    ).map((one) => [one.id, one]),
  );
  const back = lines.map(({ lineId, quantity }) => {
    const one = known.get(lineId);
    if (!one) throw new AppError('not_found');
    const amount = returnValue(one, one.returned, quantity, currency);
    return { ...one, back: quantity, amount };
  });
  const amount = back.reduce((sum, one) => sum + one.amount, 0n);
  const row = await tx.orderReturn.create({
    data: {
      businessId,
      orderId: id,
      key: nonce,
      reason,
      amount,
      restocked: restock,
      actorType: actor.type,
      actorId: actor.id,
    },
    select: { id: true },
  });
  await tx.orderReturnLine.createMany({
    data: back.map((one) => ({
      businessId,
      returnId: row.id,
      lineId: one.id,
      quantity: one.back,
      amount: one.amount,
    })),
  });
  for (const one of byVariant(back)) {
    await tx.orderLine.updateMany({
      where: { id: one.id },
      data: { returned: { increment: one.back }, version: { increment: 1 } },
    });
    const [hold] = one.holds;
    if (!restock) continue;
    // A completely short offline line never had a stock hold. An actual returned
    // piece still belongs in the selling branch when it is fit to sell.
    let warehouseId = hold?.warehouseId;
    if (
      !warehouseId &&
      order.channel === 'pos' &&
      (await tx.tillConflict.count({ where: { orderId: id, variantId: one.variantId } }))
    ) {
      const warehouse = await findWarehouse(scope, order.branchId);
      if (!warehouse) throw new AppError('not_found');
      warehouseId = warehouse.id;
    }
    if (warehouseId)
      await moveStock(scope, {
        warehouseId,
        variantId: one.variantId,
        kind: 'return',
        quantity: one.back,
        unitCost: one.unitCost ?? undefined,
        key: `return:${row.id}:${one.id}`,
        orderId: id,
      });
  }
  const changed = await tx.order.update({
    where: { id },
    data: { version: { increment: 1 } },
  });
  await addEvent(scope, id, 'returned', { reason, amount: amount.toString() });
  await writeAudit(scope, {
    action: 'order.return',
    targetType: 'Order',
    targetId: id,
    after: {
      number: order.number,
      amount: audited(amount, currency),
      count: back.length,
      restock,
    },
  });
  await tellBuyer(scope, changed, 'returned');
  return row.id;
}

const refunding = z.strictObject({
  ...revision,
  nonce: z.uuid(),
  amount: z.bigint().positive(),
  method: z.enum(['cash', 'card', 'transfer']),
  note: line(200),
});
/**
 * Writes down that a person has given money back, also a part. The program itself moves no money, and
 * never more is written than came in.
 */
export async function recordRefund(scope: TenantScope, raw: z.input<typeof refunding>) {
  const { grant } = await begin(scope, 'payment.refund');
  const { id, version, ...back } = refunding.parse(raw);
  const order = onlyAllowed(grant, await lockOrder(scope, id));
  const same = await scope.tx.refund.findFirst({ where: { orderId: id, key: back.nonce } });
  if (same) return same.id;
  if (order.version !== version) throw new AppError('crm.conflict');
  return refundOnOrder(scope, order, back);
}
/** The caller has checked the right of the person and holds the order. */
export async function refundOnOrder(
  scope: TenantScope,
  order: Row,
  { nonce, amount, method, note }: Omit<z.output<typeof refunding>, 'id' | 'version'>,
): Promise<string> {
  const { tx, businessId, actor } = scope;
  const { id } = order;
  price(amount, currencyOf(order.currency));
  if (amount > order.paid - order.refunded) throw new AppError('shop.refund_too_much');
  const row = await tx.refund.create({
    data: {
      businessId,
      orderId: id,
      key: nonce,
      amount,
      currency: order.currency,
      method,
      note,
      actorType: actor.type,
      actorId: actor.id,
    },
    select: { id: true },
  });
  await tx.order.update({
    where: { id },
    data: { refunded: { increment: amount }, version: { increment: 1 } },
  });
  await addEvent(scope, id, 'refunded', { amount: amount.toString() });
  await writeAudit(scope, {
    action: 'order.refund',
    targetType: 'Order',
    targetId: id,
    before: { refunded: audited(order.refunded, order.currency) },
    after: {
      number: order.number,
      refunded: audited(order.refunded + amount, order.currency),
      method,
    },
  });
  return row.id;
}
