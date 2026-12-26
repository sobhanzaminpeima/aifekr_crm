import { z } from 'zod';
import { onlyAllowed } from '@/lib/access/records';
import { hashToken, isToken, newToken } from '@/lib/accounts/token';
import { raiseAlert } from '@/lib/alerts';
import { writeAudit } from '@/lib/audit';
import { lockBusiness } from '@/lib/business/lock';
import { requireModule } from '@/lib/business/modules';
import { databaseNow, type TenantScope } from '@/lib/db';
import { announce } from '@/lib/events';
import { AppError } from '@/lib/errors';
import { money } from '@/lib/money';
import { openOf as openOfInvoice } from '@/lib/invoices/balance';
import { note } from '@/lib/invoices/common';
import { lockInvoice } from '@/lib/invoices/invoices';
import { addPaid, numberOf, paidKind, tellOwner, whoLooks } from '@/lib/invoices/settle';
import { enqueue } from '@/lib/outbox';
import { payWay, type Answer, type PaymentProvider, type Run, type Visit } from '@/lib/payment';
import { moneySetting } from '@/lib/invoices/setting';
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

/** What still can be paid for an order: without what came back, and without what was credited. */
export async function openForOrder(
  { tx }: TenantScope,
  order: Parameters<typeof openOf>[0] & { id: string },
) {
  const back = await tx.orderReturn.aggregate({
    where: { orderId: order.id },
    _sum: { amount: true },
  });
  const open = openOf(order, back._sum.amount ?? 0n);
  const invoice = await tx.invoice.findFirst({
    where: { orderId: order.id, kind: 'invoice', status: 'issued' },
    select: { total: true, paid: true, refunded: true, credited: true },
  });
  const left = invoice ? openOfInvoice(invoice) : open;
  return left < open ? left : open;
}
const PAYABLE = ['waiting', 'confirmed', 'sent', 'delivered'];

type Subject = { orderId: string } | { invoiceId: string };
const subjectOf = (row: { orderId: string | null; invoiceId: string | null }): Subject =>
  row.orderId ? { orderId: row.orderId } : { invoiceId: row.invoiceId! };

type Link = { amount: bigint; currency: string; provider: string; expiresAt: Date | null };
/** One link. The older ones of the same order or invoice stop working. */
export async function writeLink(scope: TenantScope, subject: Subject, link: Link) {
  const { tx, businessId, actor } = scope;
  // Not failed: somebody may be at the bank with one of them, and that money must be found.
  await tx.payment.updateMany({
    where: { ...subject, method: 'online', status: 'started' },
    data: { note: REPLACED, version: { increment: 1 } },
  });
  const token = newToken();
  const { id } = await tx.payment.create({
    data: {
      ...subject,
      ...link,
      businessId,
      method: 'online',
      status: 'started',
      tokenHash: hashToken(token),
      actorType: actor.type,
      actorId: actor.id,
    },
    select: { id: true },
  });
  return { id, token };
}

/** One link to pay what is open of an order. `until` counts when no pieces are held for it. */
export async function openPayment(
  scope: TenantScope,
  order: Row,
  provider: string,
  until: Date | null = null,
) {
  const amount = await openForOrder(scope, order);
  if (!PAYABLE.includes(order.status) || amount <= 0n) throw new AppError('crm.conflict');
  return writeLink(
    scope,
    { orderId: order.id },
    { amount, provider, currency: order.currency, expiresAt: order.holdUntil ?? until },
  );
}

/** The payment behind a link, with what the page of the payment shows. Nothing about the buyer. */
export async function paymentByToken(scope: TenantScope, token: string) {
  if (!isToken(token)) throw new AppError('not_found');
  const row = await scope.tx.payment.findFirst({
    where: { tokenHash: hashToken(token), method: 'online' },
    include: {
      tries: { orderBy: { id: 'desc' }, take: 1, select: { state: true } },
      invoice: {
        select: {
          id: true,
          year: true,
          number: true,
          status: true,
          shipping: true,
          total: true,
          paid: true,
          refunded: true,
          credited: true,
          lines: {
            orderBy: { position: 'asc' },
            select: { id: true, title: true, quantity: true, total: true },
          },
        },
      },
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
  const { order, invoice, tries, ...payment } = row;
  const open = order ? await openForOrder(scope, order) : openOfInvoice(invoice!);
  const claimed = await scope.tx.payment.findFirst({
    where: {
      ...(order ? { orderId: order.id } : { invoiceId: invoice!.id }),
      status: 'started',
      claimId: { not: null },
    },
    select: { id: true },
  });
  return {
    ...payment,
    /** The payment, of this link or another one, whose money the bank was asked to give us. */
    claimedBy: claimed?.id ?? null,
    order: order && {
      ...order,
      taxAdded: order.lines.reduce((sum, one) => (one.taxIncluded ? sum : sum + one.tax), 0n),
    },
    invoice,
    /** How the last visit to the bank ended, or null before the first one. */
    lastVisit: tries[0]?.state ?? null,
    /** Paid a second time. The bank gives that money back by itself. */
    isDouble: tries[0]?.state === 'left',
    region,
    currency: currencyOf(row.currency),
    shop,
    locale: t.locale,
    canStillPay: order ? PAYABLE.includes(order.status) : true,
    // Also when something else was paid meanwhile, so nobody pays twice with an old link.
    isOver:
      row.note === REPLACED ||
      row.amount > open ||
      (row.expiresAt !== null && row.expiresAt <= (await databaseNow(scope.tx))),
  };
}

/** So often a buyer can go to the bank with one link. */
const MOST_VISITS = 20;

/** Sends the buyer to the provider. Not after the time of the pieces is over. */
export async function beginPayment(
  run: Run,
  provider: PaymentProvider,
  token: string,
  page: string,
): Promise<string> {
  const read = () =>
    run(async (scope) => {
      const found = await paymentByToken(scope, token);
      await requireModule(scope, found.order ? 'shop' : 'invoices');
      return found;
    });
  let payment = await read();
  // The buyer may have paid with an older link, or in another window, and not come back.
  const others = provider.manyVisits ? undefined : payment.id;
  if (await checkSubject(run, provider, subjectOf(payment), others)) payment = await read();
  if (
    payment.status !== 'started' ||
    payment.provider !== provider.name ||
    !payment.canStillPay ||
    payment.isOver
  )
    throw new AppError('shop.payment_over');
  // Its money may have been taken already. Whoever pays now would only wait for it to come back.
  if (payment.claimedBy) throw new AppError('shop.payment_pending');
  const { reference, url, accountId } = await provider.start({
    paymentId: payment.id,
    amount: money(payment.amount, payment.currency),
    page,
    title: `${payment.shop} - ${payment.order?.number ?? numberOf(payment.invoice!)}`,
  });
  await run(async (scope) => {
    const { tx, businessId } = scope;
    await lockBusiness(scope);
    const { count } = await tx.payment.updateMany({
      where: {
        id: payment.id,
        status: 'started',
        ...(provider.manyVisits ? {} : { OR: [{ reference: null }, { reference }] }),
      },
      data: { reference },
    });
    if (count !== 1) throw new AppError('shop.payment_over');
    const there = await tx.paymentTry.findFirst({ where: { provider: provider.name, reference } });
    if (there && there.paymentId !== payment.id) throw new AppError('shop.payment_over');
    if (there) return;
    if ((await tx.paymentTry.count({ where: { paymentId: payment.id } })) >= MOST_VISITS)
      throw new AppError('shop.payment_over');
    const { id } = await tx.paymentTry.create({
      data: {
        businessId,
        paymentId: payment.id,
        provider: provider.name,
        reference,
        url,
        accountId,
      },
      select: { id: true },
    });
    await askLater(scope, id, 0);
  });
  return url;
}

export const CHECK_TOPIC = 'payment.check';
/** Minutes after which a visit is asked about again, when the buyer has not come back. */
const WAITS = [5, 15, 30, 60, 180, 720, 1440];
async function askLater(scope: TenantScope, id: string, round: number): Promise<void> {
  const due = (await databaseNow(scope.tx)).getTime() + WAITS[round]! * 60_000;
  await enqueue(
    scope,
    { topic: CHECK_TOPIC, payload: { id, round }, idempotencyKey: `${id}:${round}` },
    new Date(due),
  );
}
const OPEN = ['open', 'unclear'];

/**
 * Asks about a visit whose buyer did not come back, again and again with longer pauses. At the end it
 * is closed, or a person is told that nobody knows where the money is.
 */
export async function reconcile(
  run: Run,
  provider: PaymentProvider | null,
  id: string,
  round: number,
): Promise<void> {
  const read = () =>
    run(({ tx }) =>
      tx.paymentTry.findFirst({
        where: { id, state: { in: OPEN } },
        include: { payment: true },
      }),
    );
  let visit = await read();
  if (!visit) return;
  const isOurs = provider !== null && provider.name === visit.provider;
  if (isOurs) await checkPayment(run, provider, visit.paymentId);
  visit = await read();
  if (!visit) return;
  if (round + 1 < WAITS.length) return run((scope) => askLater(scope, id, round + 1));
  const { payment, reference } = visit;
  const seen =
    isOurs && provider.look && payment.claimId !== id
      ? await provider.look({
          reference,
          paymentId: payment.id,
          amount: money(payment.amount, currencyOf(payment.currency)),
        })
      : isOurs && !provider.look
        ? 'waiting'
        : 'unknown';
  // After the payment is over, another visit brings nothing: the bank gives its money back by itself.
  const state =
    payment.status !== 'started' || seen === 'waiting'
      ? 'left'
      : seen === 'failed'
        ? 'failed'
        : 'unclear';
  await run(async (scope) => {
    await lockBusiness(scope);
    const { count } = await scope.tx.paymentTry.updateMany({
      where: { id, state: 'open' },
      data: { state, version: { increment: 1 } },
    });
    if (count === 0 || state !== 'unclear') return;
    if (payment.orderId)
      await tellColleague(scope, await lockOrder(scope, payment.orderId), 'order_problem');
    else await tellOwner(scope, await lockInvoice(scope, payment.invoiceId!), 'invoice_problem');
  });
}

/** Asks about everything that was begun at the bank. How many payments were asked about? */
async function checkSubject(
  run: Run,
  provider: PaymentProvider,
  subject: Subject,
  except?: string,
) {
  const begun = await run(({ tx }) =>
    tx.payment.findMany({
      where: {
        ...subject,
        provider: provider.name,
        status: 'started',
        tries: { some: { state: { in: OPEN } } },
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
  const row = await run(({ tx }) =>
    tx.payment.findFirst({
      where: { id: paymentId },
      include: {
        tries: { where: { state: { in: OPEN } }, orderBy: { id: 'desc' }, take: MOST_VISITS },
      },
    }),
  );
  if (!row || row.provider !== provider.name) throw new AppError('not_found');
  if (row.status === 'failed') return 'failed';
  if (row.status === 'verified')
    return run((scope) => settlePayment(scope, paymentId, { status: 'pending' }));
  // Whoever is being settled comes first: the others wait for it.
  const visits = row.tries.toSorted(
    (a, b) => Number(b.id === row.claimId) - Number(a.id === row.claimId),
  );
  let result: Settled = visits.length > 0 ? 'failed' : 'pending';
  for (const { id, reference } of visits) {
    const visit: Visit = {
      paymentId,
      reference,
      amount: money(row.amount, currencyOf(row.currency)),
    };
    const one = await checkVisit(run, provider, id, visit);
    if (one === 'paid' || one === 'late') return one;
    if (one === 'pending') result = 'pending';
  }
  return result;
}

async function checkVisit(
  run: Run,
  provider: PaymentProvider,
  id: string,
  visit: Visit,
): Promise<Settled> {
  if (provider.look) {
    const seen = await provider.look(visit);
    if (seen === 'failed') return run((scope) => endVisit(scope, visit.paymentId, id, 'failed'));
    if (seen !== 'ready') return 'pending';
    // Before the money is taken: only one visit may bring it, and only while something is open.
    const mine = await run((scope) => claim(scope, visit.paymentId, id));
    if (mine !== 'mine') return mine;
  }
  const answer = await provider.verify(visit);
  // Whoever was allowed to take the money stays so: maybe it was taken and the answer was lost.
  if (answer.status === 'pending') return 'pending';
  if (answer.status === 'failed' && !answer.reason && provider.manyVisits)
    return run((scope) => endVisit(scope, visit.paymentId, id, 'failed'));
  return run((scope) => settlePayment(scope, visit.paymentId, answer, id));
}

/** Closes one visit without money. The link still works. */
async function endVisit(
  scope: TenantScope,
  paymentId: string,
  id: string,
  state: 'failed' | 'left',
): Promise<Settled> {
  const { tx } = scope;
  await lockBusiness(scope);
  await tx.paymentTry.updateMany({
    where: { id, state: { in: OPEN } },
    data: { state, version: { increment: 1 } },
  });
  await tx.payment.updateMany({
    where: { id: paymentId, claimId: id, status: 'started' },
    data: { claimId: null },
  });
  const { status } = await tx.payment.findFirstOrThrow({ where: { id: paymentId } });
  return status === 'verified' ? 'paid' : 'failed';
}

/**
 * May this visit bring the money? When something else was paid meanwhile it is left alone, and the
 * bank gives the money back by itself. So a buyer who pays in two windows pays once.
 */
async function claim(scope: TenantScope, paymentId: string, id: string): Promise<'mine' | Settled> {
  const { tx } = scope;
  await lockBusiness(scope);
  const payment = await tx.payment.findFirstOrThrow({ where: { id: paymentId } });
  if (payment.claimId === id && payment.status === 'started') return 'mine';
  if (payment.status !== 'started') return endVisit(scope, paymentId, id, 'left');
  const subject = subjectOf(payment);
  const busy = await tx.payment.findFirst({
    where: { ...subject, status: 'started', claimId: { not: null } },
    select: { id: true },
  });
  if (busy) return 'pending';
  let open: bigint;
  if (payment.orderId) {
    const order = await lockOrder(scope, payment.orderId);
    const isDead = order.status === 'cancelled' && !canWake(order);
    open = isDead ? 0n : await openForOrder(scope, order);
  } else open = openOfInvoice(await lockInvoice(scope, payment.invoiceId!));
  if (payment.amount > open) return endVisit(scope, paymentId, id, 'left');
  await tx.payment.update({ where: { id: paymentId }, data: { claimId: id } });
  return 'mine';
}
/** An order that was confirmed before has its movements already, so only a person brings it back. */
const canWake = (order: Row) =>
  order.status === 'cancelled' && order.cancelReason === EXPIRED && !order.confirmedAt;

async function settlePayment(
  scope: TenantScope,
  id: string,
  answer: Answer,
  visitId?: string,
): Promise<Settled> {
  const { tx } = scope;
  await lockBusiness(scope);
  const which = await tx.payment.findFirst({
    where: { id },
    select: { orderId: true, invoiceId: true },
  });
  if (!which) throw new AppError('not_found');
  if (!which.orderId) return settleInvoice(scope, which.invoiceId!, id, answer, visitId);
  let order = await lockOrder(scope, which.orderId);
  const payment = await tx.payment.findFirstOrThrow({ where: { id } });
  if (payment.status === 'failed') return 'failed';
  if (payment.status === 'verified') return order.status === 'cancelled' ? 'late' : 'paid';
  if (answer.status === 'pending') return 'pending';
  if (!fits(answer, payment, order.currency)) {
    const reason = await failPayment(scope, id, answer, visitId);
    await addEvent(scope, order.id, 'payment_failed', { reason });
    if (reason === 'amount') await tellColleague(scope, order, 'order_problem');
    return 'failed';
  }
  await finishPayment(scope, id, answer.receipt, visitId);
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
  if (canWake(order)) order = await wakeOrder(scope, order);
  order = await confirmPaid(scope, order);
  if (order.status === 'cancelled') {
    // The money is here and the goods are not. A person gives it back and writes it down.
    await tellBuyer(scope, order, 'late');
    await tellColleague(scope, order, 'order_problem');
    return 'late';
  }
  await tellPaid(scope, order);
  if (keptOf(order) >= order.total) await announce(scope, 'order.paid', order.id);
  // More than the order costs, or no goods for it: a person has to look.
  const isWrong = keptOf(order) > order.total || isStuck(order);
  await tellColleague(scope, order, isWrong ? 'order_problem' : 'order_paid');
  return 'paid';
}

type Paid = Extract<Answer, { status: 'paid' }>;
/** Our amount, our currency, our order. Anything else is not this payment. */
const fits = (
  answer: Answer,
  payment: { amount: bigint; currency: string },
  currency: string,
): answer is Paid =>
  answer.status === 'paid' &&
  answer.amount.amount === payment.amount &&
  answer.amount.currency === payment.currency &&
  payment.currency === currency;
async function failPayment({ tx }: TenantScope, id: string, answer: Answer, visitId?: string) {
  // Money may have come in that we did not ask for. A person has to look at the provider.
  const isOther = answer.status === 'paid' || (answer.status === 'failed' && !!answer.reason);
  await tx.payment.updateMany({
    where: { id, status: 'started' },
    data: {
      status: 'failed',
      version: { increment: 1 },
      ...(isOther ? { note: 'amount' } : {}),
      ...(answer.status === 'paid' ? { receipt: answer.receipt } : {}),
    },
  });
  if (visitId) await closeVisit(tx, visitId, 'failed');
  return isOther ? 'amount' : 'refused';
}
async function finishPayment({ tx }: TenantScope, id: string, receipt: string, visitId?: string) {
  const visit = visitId ? await closeVisit(tx, visitId, 'paid') : null;
  await tx.payment.updateMany({
    where: { id, status: 'started' },
    data: {
      status: 'verified',
      receipt,
      ...(visit ? { reference: visit.reference } : {}),
      verifiedAt: await databaseNow(tx),
      version: { increment: 1 },
    },
  });
}
const closeVisit = (tx: TenantScope['tx'], id: string, state: 'paid' | 'failed') =>
  tx.paymentTry.update({
    where: { id },
    data: { state, version: { increment: 1 } },
    select: { reference: true },
  });

/** The same for an invoice that has no order: nothing has to be packed, only the sum changes. */
async function settleInvoice(
  scope: TenantScope,
  invoiceId: string,
  id: string,
  answer: Answer,
  visitId?: string,
): Promise<Settled> {
  const invoice = await lockInvoice(scope, invoiceId);
  const payment = await scope.tx.payment.findFirstOrThrow({ where: { id } });
  if (payment.status === 'failed') return 'failed';
  if (payment.status === 'verified') return 'paid';
  if (answer.status === 'pending') return 'pending';
  if (!fits(answer, payment, invoice.currency)) {
    const reason = await failPayment(scope, id, answer, visitId);
    await note(scope, 'invoice', invoiceId, 'payment_failed', { reason });
    if (reason === 'amount') await tellOwner(scope, invoice, 'invoice_problem');
    return 'failed';
  }
  await finishPayment(scope, id, answer.receipt, visitId);
  const row = await addPaid(scope, invoice, payment.amount, payment.method);
  await tellOwner(scope, row, paidKind(row));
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
  for (const userId of await whoLooks(scope, order.ownerId))
    await raiseAlert(scope, userId, kind, {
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
  if (provider) await checkSubject(run, provider, { orderId });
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
  const { id, version, nonce, ...money } = recording.parse(raw);
  const order = onlyAllowed(grant, await lockOrder(scope, id));
  return recordOnOrder(scope, order, version, { provider: 'hand', reference: nonce, ...money });
}

export type ByHand = {
  /** `hand`, or `cheque` with the id of the cheque as the reference. */
  provider: 'hand' | 'cheque';
  reference: string;
  amount: bigint;
  method: 'cash' | 'card' | 'transfer' | 'cheque';
  receipt: string;
  /** A deposit that stands in the bank account. */
  isInBank?: boolean;
};
/** The caller has checked the right of the person and holds the order. */
export async function recordOnOrder(
  scope: TenantScope,
  order: Row,
  version: number,
  { provider, reference, amount, method, receipt, isInBank = false }: ByHand,
): Promise<string> {
  const { tx, businessId, actor } = scope;
  const { id } = order;
  const same = await tx.payment.findFirst({ where: { provider, reference } });
  if (same) {
    if (same.orderId !== id) throw new AppError('crm.conflict');
    return same.id;
  }
  if (order.version !== version) throw new AppError('crm.conflict');
  // What is in the bank already is written down, also when the order was cancelled meanwhile.
  const isThere = provider === 'cheque' || isInBank;
  if (order.status === 'draft' || (order.status === 'cancelled' && !isThere))
    throw new AppError('crm.conflict');
  price(amount, currencyOf(order.currency));
  // The money of a cheque is in the bank already, also when it is too much.
  if (provider === 'hand' && amount > (await openForOrder(scope, order)))
    throw new AppError('shop.paid_too_much');
  const row = await tx.payment.create({
    data: {
      businessId,
      orderId: id,
      provider,
      reference,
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
  if (order.status !== 'cancelled' && keptOf(changed) >= changed.total)
    await announce(scope, 'order.paid', id);
  if (order.status === 'cancelled') await tellColleague(scope, changed, 'order_problem');
  if (isStuck(changed)) {
    const done = await confirmPaid(scope, changed);
    await tellPaid(scope, done);
    if (isStuck(done)) await tellColleague(scope, done, 'order_problem');
  }
  return row.id;
}

const linking = z.strictObject({ id: z.uuid(), version: z.int().positive() });
/** An address to pay an order, for a colleague who hands it to the customer. */
export async function makeOrderLink(scope: TenantScope, raw: z.input<typeof linking>) {
  const { grant } = await begin(scope, 'payment.link');
  const { id, version } = linking.parse(raw);
  const order = onlyAllowed(grant, await lockOrder(scope, id));
  if (order.version !== version) throw new AppError('crm.conflict');
  const provider = await payWay(scope);
  if (!provider) throw new AppError('payment.no_account');
  const { linkDays } = await moneySetting(scope);
  const until = new Date((await databaseNow(scope.tx)).getTime() + linkDays * 86_400_000);
  const link = await openPayment(scope, order, provider, until);
  await addEvent(scope, id, 'link');
  await writeAudit(scope, {
    action: 'order.link',
    targetType: 'Order',
    targetId: id,
    after: { number: order.number },
  });
  return link;
}
