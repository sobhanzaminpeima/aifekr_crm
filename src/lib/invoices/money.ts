import { z } from 'zod';
import { onlyAllowed } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { payWay } from '@/lib/payment';
import { audited, currencyOf, line, mayBeLine, price } from '@/lib/shop/common';
import { lockOrder } from '@/lib/shop/orders';
import { openPayment, recordOnOrder, writeLink, type ByHand } from '@/lib/shop/payments';
import { stepOf } from '@/lib/shop/pricing';
import { refundOnOrder } from '@/lib/shop/returns';
import { addMonths, type Calendar, type Day } from '@/lib/time';
import { openOf } from './balance';
import { begin, dateOf, day, note, revision, todayOf } from './common';
import { lockInvoice, openInvoice, settledOf, type InvoiceRow } from './invoices';
import { addPaid, numberOf } from './settle';
import { moneySetting } from './setting';

const isIssued = (row: InvoiceRow) => row.kind === 'invoice' && row.status === 'issued';
const mustBeIssued = (row: InvoiceRow) => {
  if (!isIssued(row)) throw new AppError('invoice.not_issued');
};

/** The invoice and, first, its order: everybody takes the two in this order. */
export async function lockBoth(scope: TenantScope, id: string) {
  const found = await scope.tx.invoice.findFirst({ where: { id }, select: { orderId: true } });
  if (!found) throw new AppError('not_found');
  const order = found.orderId ? await lockOrder(scope, found.orderId) : null;
  return { order, invoice: await lockInvoice(scope, id) };
}

const recording = z.strictObject({
  ...revision.shape,
  nonce: z.uuid(),
  amount: z.bigint().positive(),
  method: z.enum(['cash', 'card', 'transfer']),
  receipt: mayBeLine(80).default(''),
});
/** Money that a person has seen come in. Also a part of it, and never more than is open. */
export async function recordInvoicePayment(scope: TenantScope, raw: z.input<typeof recording>) {
  const { grant } = await begin(scope, 'payment.record');
  const { id, version, nonce, ...money } = recording.parse(raw);
  const { order, invoice } = await lockBoth(scope, id);
  onlyAllowed(grant, invoice);
  const by: ByHand = { provider: 'hand', reference: nonce, ...money };
  const same = await scope.tx.payment.findFirst({
    where: { provider: by.provider, reference: by.reference },
  });
  if (!same && invoice.version !== version) throw new AppError('crm.conflict');
  return takeByHand(scope, { order, invoice }, by);
}

type Both = Awaited<ReturnType<typeof lockBoth>>;
/** The caller has checked the right and holds both. A repeat gives back the same payment. */
async function takeByHand(scope: TenantScope, { order, invoice }: Both, by: ByHand) {
  const { tx, businessId, actor } = scope;
  mustBeIssued(invoice);
  price(by.amount, currencyOf(invoice.currency));
  if (order) return recordOnOrder(scope, order, order.version, by);
  const { provider, reference, amount, method, receipt } = by;
  const same = await tx.payment.findFirst({ where: { provider, reference } });
  if (same) {
    if (same.invoiceId !== invoice.id) throw new AppError('crm.conflict');
    return same.id;
  }
  // The money of a cheque is in the bank already, also when it is too much. The rest is shown as owed.
  if (provider === 'hand' && amount > openOf(invoice)) throw new AppError('shop.paid_too_much');
  const { id } = await tx.payment.create({
    data: {
      businessId,
      invoiceId: invoice.id,
      provider,
      reference,
      method,
      status: 'verified',
      amount,
      currency: invoice.currency,
      receipt: receipt || null,
      verifiedAt: await databaseNow(tx),
      actorType: actor.type,
      actorId: actor.id,
    },
    select: { id: true },
  });
  await addPaid(scope, invoice, amount, method);
  return id;
}
/** The same for a cheque or a deposit, whose service has checked the person. */
export const takeForInvoice = async (scope: TenantScope, invoiceId: string, by: ByHand) =>
  takeByHand(scope, await lockBoth(scope, invoiceId), by);

const refunding = z.strictObject({
  ...revision.shape,
  nonce: z.uuid(),
  amount: z.bigint().positive(),
  method: z.enum(['cash', 'card', 'transfer']),
  note: line(300),
});
/** Writes down money that a person has given back. The program moves none. */
export async function recordInvoiceRefund(scope: TenantScope, raw: z.input<typeof refunding>) {
  const { grant } = await begin(scope, 'payment.refund');
  const { id, version, nonce, ...back } = refunding.parse(raw);
  const { tx, businessId, actor } = scope;
  const { order, invoice } = await lockBoth(scope, id);
  onlyAllowed(grant, invoice);
  mustBeIssued(invoice);
  const same = await tx.refund.findFirst({
    where: { ...(order ? { orderId: order.id } : { invoiceId: id }), key: nonce },
  });
  if (same) return same.id;
  if (invoice.version !== version) throw new AppError('crm.conflict');
  price(back.amount, currencyOf(invoice.currency));
  if (order) return refundOnOrder(scope, order, { nonce, ...back });
  if (back.amount > invoice.paid - invoice.refunded) throw new AppError('shop.refund_too_much');
  const row = await tx.refund.create({
    data: {
      ...back,
      businessId,
      invoiceId: id,
      key: nonce,
      currency: invoice.currency,
      actorType: actor.type,
      actorId: actor.id,
    },
    select: { id: true },
  });
  await tx.invoice.update({
    where: { id },
    data: { refunded: { increment: back.amount }, version: { increment: 1 } },
  });
  await note(scope, 'invoice', id, 'refunded', { amount: back.amount.toString() });
  await writeAudit(scope, {
    action: 'invoice.refund',
    targetType: 'Invoice',
    targetId: id,
    after: {
      number: numberOf(invoice),
      refunded: audited(invoice.refunded + back.amount, invoice.currency),
      method: back.method,
    },
  });
  return row.id;
}

const linking = z.strictObject({
  ...revision.shape,
  /** Less than what is open: a part or an instalment. */
  amount: z.bigint().positive().optional(),
});
/** An address where the customer can pay. A new one takes the place of the older one. */
export async function makeLink(scope: TenantScope, raw: z.input<typeof linking>) {
  const { amount, ...which } = linking.parse(raw);
  const { grant } = await begin(scope, 'payment.link');
  const { order, invoice } = await lockBoth(scope, which.id);
  onlyAllowed(grant, invoice);
  if (invoice.version !== which.version) throw new AppError('crm.conflict');
  return linkFor(scope, { order, invoice }, amount);
}
/** The caller has checked the right of the person. */
export async function linkFor(scope: TenantScope, { order, invoice }: Both, part?: bigint) {
  mustBeIssued(invoice);
  const provider = await payWay(scope);
  if (!provider) throw new AppError('payment.no_account');
  const open = openOf(invoice);
  const amount = part ?? open;
  if (open <= 0n) throw new AppError('invoice.nothing');
  if (amount > open) throw new AppError('shop.paid_too_much');
  price(amount, currencyOf(invoice.currency));
  const { linkDays } = await moneySetting(scope);
  const expiresAt = new Date((await databaseNow(scope.tx)).getTime() + linkDays * 86_400_000);
  // The goods of an order wait for all of the money, not for a part.
  const link = order
    ? await openPayment(scope, order, provider, expiresAt)
    : await writeLink(
        scope,
        { invoiceId: invoice.id },
        { amount, provider, currency: invoice.currency, expiresAt },
      );
  const row = await scope.tx.payment.findFirstOrThrow({ where: { id: link.id } });
  await note(scope, 'invoice', invoice.id, 'link', { amount: row.amount.toString() });
  await writeAudit(scope, {
    action: 'invoice.link',
    targetType: 'Invoice',
    targetId: invoice.id,
    after: { number: numberOf(invoice), amount: audited(row.amount, invoice.currency) },
  });
  return { ...link, amount: row.amount, expiresAt: row.expiresAt };
}
/** Equal parts, one each month from the first day on. The last one takes what is left. */
export function splitPlan(
  amount: bigint,
  count: number,
  first: Day,
  calendar: Calendar,
  step: bigint,
): { dueOn: Day; amount: bigint }[] {
  const each = (amount / (BigInt(count) * step)) * step;
  return Array.from({ length: count }, (_, index) => ({
    dueOn: addMonths(first, index, calendar),
    amount: index === count - 1 ? amount - each * BigInt(count - 1) : each,
  }));
}

const planning = z.strictObject({
  ...revision.shape,
  parts: z
    .array(z.strictObject({ dueOn: day, amount: z.bigint().positive() }))
    .min(2)
    .max(60),
});
/** Divides what is open now. What was agreed before stays in the history and no longer counts. */
export async function planInvoice(scope: TenantScope, raw: z.input<typeof planning>) {
  const { parts, ...which } = planning.parse(raw);
  const { row } = await openInvoice(scope, 'invoice.edit', which);
  mustBeIssued(row);
  const { today } = await todayOf(scope);
  const currency = currencyOf(row.currency);
  if (parts.some(({ amount }) => amount % stepOf(currency) !== 0n))
    throw new AppError('shop.amount');
  if (parts.some(({ dueOn }) => dueOn < today)) throw new AppError('invoice.due_past');
  if (parts.reduce((sum, { amount }) => sum + amount, 0n) !== openOf(row))
    throw new AppError('invoice.plan_sum');
  await dropParts(scope, row.id);
  await scope.tx.instalment.createMany({
    data: parts.map((part, position) => ({
      businessId: scope.businessId,
      invoiceId: row.id,
      position,
      amount: part.amount,
      dueOn: dateOf(part.dueOn),
    })),
  });
  await planned(scope, row, settledOf(row), 'plan', parts.length);
}
/** Back to one day for all of it. */
export async function dropPlan(scope: TenantScope, raw: z.input<typeof revision>) {
  const { row } = await openInvoice(scope, 'invoice.edit', raw);
  if (row.planBase === null) return;
  await dropParts(scope, row.id);
  await planned(scope, row, null, 'plan_dropped', 0);
}
const dropParts = async ({ tx }: TenantScope, invoiceId: string) =>
  tx.instalment.updateMany({
    where: { invoiceId, cancelledAt: null },
    data: { cancelledAt: await databaseNow(tx), version: { increment: 1 } },
  });
async function planned(
  scope: TenantScope,
  row: InvoiceRow,
  planBase: bigint | null,
  kind: string,
  count: number,
) {
  await scope.tx.invoice.update({
    where: { id: row.id },
    data: { planBase, version: { increment: 1 } },
  });
  await note(scope, 'invoice', row.id, kind, { count });
  await writeAudit(scope, {
    action: 'invoice.plan',
    targetType: 'Invoice',
    targetId: row.id,
    after: { number: numberOf(row), count },
  });
}
