import { z } from 'zod';
import { onlyAllowed } from '@/lib/access/records';
import { accessOf } from '@/lib/access';
import { hashToken, isToken, newToken } from '@/lib/accounts/token';
import { raiseAlert } from '@/lib/alerts';
import { writeAudit } from '@/lib/audit';
import { lockBusiness } from '@/lib/business/lock';
import { requireModule } from '@/lib/business/modules';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { money } from '@/lib/money';
import type { Answer, PaymentProvider, Run } from '@/lib/payment';
import { localDigits } from '@/lib/text/digits';
import { audited, begin, currencyOf, mayBeLine, price } from './common';
import { tellBuyer, wordsFor } from './notices';
import {
  addEvent,
  confirmCore,
  expireOrder,
  EXPIRED,
  keptOf,
  lockOrder,
  openOf,
  placeCore,
  type Row,
} from './orders';

// Money that comes in. An order counts as paid only after our server has asked the provider and the
// amount, the currency and the order fit. What the browser says is never enough.

/** The note of a link after which there is a newer one. */
const REPLACED = 'replaced';

/** One link to pay what is open. Older links of the order stop working. */
export async function openPayment(scope: TenantScope, order: Row, provider: string) {
  const { tx, businessId, actor } = scope;
  const open = openOf(order);
  if (order.status !== 'waiting' || open <= 0n) throw new AppError('crm.conflict');
  // Not failed: somebody may be at the bank with one of them, and that money must be found.
  await tx.payment.updateMany({
    where: { orderId: order.id, method: 'online', status: 'started' },
    data: { note: REPLACED, version: { increment: 1 } },
  });
  const token = newToken();
  const { id } = await tx.payment.create({
    data: {
      businessId,
      orderId: order.id,
      provider,
      method: 'online',
      status: 'started',
      amount: open,
      currency: order.currency,
      tokenHash: hashToken(token),
      expiresAt: order.holdUntil,
      actorType: actor.type,
      actorId: actor.id,
    },
    select: { id: true },
  });
  return { id, token };
}

/** The payment behind a link, with what the page of the payment shows. Nothing about the buyer. */
export async function paymentByToken(scope: TenantScope, token: string) {
  if (!isToken(token)) throw new AppError('not_found');
  const row = await scope.tx.payment.findFirst({
    where: { tokenHash: hashToken(token), method: 'online' },
    include: {
      order: {
        select: {
          id: true,
          number: true,
          status: true,
          trackingCode: true,
          cancelReason: true,
          shipping: true,
          discountTotal: true,
          total: true,
          paid: true,
          refunded: true,
          lines: {
            orderBy: { position: 'asc' },
            select: {
              id: true,
              title: true,
              quantity: true,
              unitPrice: true,
              tax: true,
              taxIncluded: true,
            },
          },
        },
      },
    },
  });
  if (!row) throw new AppError('not_found');
  const { t, shop, region } = await wordsFor(scope);
  return {
    ...row,
    region,
    taxAdded: row.order.lines.reduce((sum, one) => (one.taxIncluded ? sum : sum + one.tax), 0n),
    currency: currencyOf(row.currency),
    shop,
    locale: t.locale,
    // Also when something else was paid meanwhile, so nobody pays twice with an old link.
    isOver:
      row.note === REPLACED ||
      row.amount !== openOf(row.order) ||
      (row.expiresAt !== null && row.expiresAt <= (await databaseNow(scope.tx))),
  };
}

/** Sends the buyer to the provider. Not after the time of the pieces is over. */
export async function beginPayment(
  run: Run,
  provider: PaymentProvider,
  token: string,
  page: string,
): Promise<string> {
  const read = () =>
    run(async (scope) => {
      await requireModule(scope, 'shop');
      return paymentByToken(scope, token);
    });
  let payment = await read();
  // The buyer may have paid with an older link and not come back.
  if (await checkOrder(run, provider, payment.order.id, payment.id)) payment = await read();
  if (
    payment.status !== 'started' ||
    payment.provider !== provider.name ||
    payment.order.status !== 'waiting' ||
    payment.isOver
  )
    throw new AppError('shop.payment_over');
  const { reference, url } = await provider.start({
    paymentId: payment.id,
    amount: money(payment.amount, payment.currency),
    page,
  });
  await run(async ({ tx }) => {
    const { count } = await tx.$queryRaw<{ count: number }[]>`
      with changed as (
        update "Payment" set "reference" = ${reference}, "updatedAt" = now()
        where "id" = ${payment.id}::uuid and "status" = 'started'
          and ("reference" is null or "reference" = ${reference}) returning 1
      ) select count(*)::int as "count" from changed`.then(([row]) => row!);
    if (count !== 1) throw new AppError('shop.payment_over');
  });
  return url;
}

/** Asks about everything that was begun at the bank for this order. How many were asked about? */
async function checkOrder(run: Run, provider: PaymentProvider, orderId: string, except?: string) {
  const begun = await run(({ tx }) =>
    tx.payment.findMany({
      where: {
        orderId,
        provider: provider.name,
        status: 'started',
        reference: { not: null },
        ...(except ? { id: { not: except } } : {}),
      },
      orderBy: { id: 'desc' },
      take: 10,
      select: { id: true },
    }),
  );
  for (const { id } of begun) await checkPayment(run, provider, id);
  return begun.length;
}

export type Settled = 'paid' | 'failed' | 'pending' | 'late';

/** Asks the provider and writes down what it says. Safe to call again and from two places at once. */
export async function checkPayment(
  run: Run,
  provider: PaymentProvider,
  paymentId: string,
): Promise<Settled> {
  const row = await run(({ tx }) => tx.payment.findFirst({ where: { id: paymentId } }));
  if (!row || row.provider !== provider.name) throw new AppError('not_found');
  if (row.status === 'failed') return 'failed';
  let answer: Answer = { status: 'pending' };
  if (row.status === 'started') {
    if (!row.reference) return 'pending';
    answer = await provider.verify({
      paymentId,
      reference: row.reference,
      amount: money(row.amount, currencyOf(row.currency)),
    });
    if (answer.status === 'pending') return 'pending';
  }
  return run((scope) => settlePayment(scope, paymentId, answer));
}

async function settlePayment(scope: TenantScope, id: string, answer: Answer): Promise<Settled> {
  const { tx } = scope;
  await lockBusiness(scope);
  const which = await tx.payment.findFirst({ where: { id }, select: { orderId: true } });
  if (!which) throw new AppError('not_found');
  let order = await lockOrder(scope, which.orderId);
  const payment = await tx.payment.findFirstOrThrow({ where: { id } });
  if (payment.status === 'failed') return 'failed';
  if (payment.status === 'verified') return order.status === 'cancelled' ? 'late' : 'paid';
  if (answer.status === 'pending') return 'pending';
  const fits =
    answer.status === 'paid' &&
    answer.amount.amount === payment.amount &&
    answer.amount.currency === payment.currency &&
    payment.currency === order.currency;
  if (!fits) {
    await tx.payment.updateMany({
      where: { id, status: 'started' },
      data: {
        status: 'failed',
        version: { increment: 1 },
        // Money may have come in that we did not ask for. A person has to look at the provider.
        ...(answer.status === 'paid' ? { note: 'amount', receipt: answer.receipt } : {}),
      },
    });
    await addEvent(scope, order.id, 'payment_failed', {
      reason: answer.status === 'paid' ? 'amount' : 'refused',
    });
    if (answer.status === 'paid') await tellColleague(scope, order, 'order_problem');
    return 'failed';
  }
  await tx.payment.updateMany({
    where: { id, status: 'started' },
    data: {
      status: 'verified',
      receipt: answer.receipt,
      verifiedAt: await databaseNow(tx),
      version: { increment: 1 },
    },
  });
  order = await tx.order.update({
    where: { id: order.id },
    data: { paid: { increment: payment.amount }, version: { increment: 1 } },
  });
  await addEvent(scope, order.id, 'paid', { amount: payment.amount.toString() });
  await writeAudit(scope, {
    action: 'order.paid',
    targetType: 'Order',
    targetId: order.id,
    after: {
      number: order.number,
      paid: audited(order.paid, order.currency),
      method: payment.method,
    },
  });
  // An order that was confirmed before has its movements already, so only a person brings it back.
  if (order.status === 'cancelled' && order.cancelReason === EXPIRED && !order.confirmedAt)
    order = await wakeOrder(scope, order);
  order = await confirmPaid(scope, order);
  if (order.status === 'cancelled') {
    // The money is here and the goods are not. A person gives it back and writes it down.
    await tellBuyer(scope, order, 'late');
    await tellColleague(scope, order, 'order_problem');
    return 'late';
  }
  await tellPaid(scope, order);
  // More than the order costs, or no goods for it: a person has to look.
  const isWrong = keptOf(order) > order.total || isStuck(order);
  await tellColleague(scope, order, isWrong ? 'order_problem' : 'order_paid');
  return 'paid';
}

/** Paid, but the goods are not on the shelf: somebody counted fewer than were promised. */
const isStuck = (order: Row) => order.status === 'waiting' && openOf(order) === 0n;
const tellPaid = (scope: TenantScope, order: Row) =>
  tellBuyer(scope, order, isStuck(order) ? 'checking' : 'paid');

/**
 * Confirms an order whose money is here. The money stays written down also when the pieces are not
 * there: then the order goes on waiting, without an end, for a person.
 */
async function confirmPaid(scope: TenantScope, order: Row): Promise<Row> {
  if (!isStuck(order)) return order;
  const { tx } = scope;
  await tx.$executeRaw`savepoint confirm_paid`;
  try {
    return await confirmCore(scope, order, true);
  } catch (error) {
    if (!(error instanceof AppError) || error.code !== 'shop.sold_out') throw error;
    await tx.$executeRaw`rollback to savepoint confirm_paid`;
    return order;
  }
}

/** Paid just after the time was over: if every piece is still there, the order goes on. */
async function wakeOrder(scope: TenantScope, order: Row): Promise<Row> {
  const { tx } = scope;
  await tx.$executeRaw`savepoint wake_order`;
  try {
    await tx.order.update({
      where: { id: order.id },
      data: { status: 'draft', cancelledAt: null, cancelReason: null },
    });
    return await placeCore(scope, { ...order, status: 'draft' }, null);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    await tx.$executeRaw`rollback to savepoint wake_order`;
    return order;
  }
}

async function tellColleague(
  scope: TenantScope,
  order: Row,
  kind: 'order_paid' | 'order_problem',
): Promise<void> {
  const { t, shop } = await wordsFor(scope);
  // Somebody who works here no more gets nothing. The list of the orders shows it to everybody else.
  if (!(await accessOf({ ...scope, actor: { type: 'user', id: order.ownerId } }))) return;
  await raiseAlert(scope, order.ownerId, kind, {
    business: shop,
    number: localDigits(order.number, t.locale),
  });
}

/**
 * The time of an order is over. The buyer may have paid without coming back, so the provider is
 * asked first; only then the pieces are free again.
 */
export async function endWaiting(
  run: Run,
  provider: PaymentProvider | null,
  orderId: string,
): Promise<void> {
  if (provider) await checkOrder(run, provider, orderId);
  await run(async (scope) => {
    await lockBusiness(scope);
    await expireOrder(scope, orderId);
  });
}

const recording = z.strictObject({
  id: z.uuid(),
  version: z.int().positive(),
  nonce: z.uuid(),
  amount: z.bigint().positive(),
  method: z.enum(['cash', 'card', 'transfer']),
  receipt: mayBeLine(80).default(''),
});
/** Money that a person has seen come in: cash, a card, a transfer. Also a part of it. */
export async function recordPayment(scope: TenantScope, raw: z.input<typeof recording>) {
  const { grant } = await begin(scope, 'payment.record');
  const { id, version, nonce, amount, method, receipt } = recording.parse(raw);
  const { tx, businessId, actor } = scope;
  const order = onlyAllowed(grant, await lockOrder(scope, id));
  const same = await tx.payment.findFirst({ where: { provider: 'hand', reference: nonce } });
  if (same) {
    if (same.orderId !== id) throw new AppError('crm.conflict');
    return same.id;
  }
  if (order.version !== version) throw new AppError('crm.conflict');
  if (order.status === 'draft' || order.status === 'cancelled') throw new AppError('crm.conflict');
  price(amount, currencyOf(order.currency));
  const back = await tx.orderReturn.aggregate({ where: { orderId: id }, _sum: { amount: true } });
  if (amount > openOf(order, back._sum.amount ?? 0n)) throw new AppError('shop.paid_too_much');
  const row = await tx.payment.create({
    data: {
      businessId,
      orderId: id,
      provider: 'hand',
      reference: nonce,
      method,
      status: 'verified',
      amount,
      currency: order.currency,
      receipt: receipt || null,
      verifiedAt: await databaseNow(tx),
      actorType: actor.type,
      actorId: actor.id,
    },
    select: { id: true },
  });
  const changed = await tx.order.update({
    where: { id },
    data: { paid: { increment: amount }, version: { increment: 1 } },
  });
  await addEvent(scope, id, 'paid', { amount: amount.toString() });
  await writeAudit(scope, {
    action: 'order.paid',
    targetType: 'Order',
    targetId: id,
    after: { number: order.number, paid: audited(changed.paid, order.currency), method },
  });
  if (isStuck(changed)) {
    const done = await confirmPaid(scope, changed);
    await tellPaid(scope, done);
    if (isStuck(done)) await tellColleague(scope, done, 'order_problem');
  }
  return row.id;
}
