import { z } from 'zod';
import { writePlatformAudit } from '@/lib/audit';
import {
  billingRules,
  perMonth,
  placeOf,
  RULES,
  rulesSchema,
  type BillingRules,
} from '@/lib/billing/rules';
import { databaseNow, type PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { isCurrency } from '@/lib/money/currency';
import { cleanLine } from '@/lib/text/normalize';
import { addMonths, dayIn, periodDays, startOfDay, type Day } from '@/lib/time';
import { mayPlatform } from './actions';
import { askApproval, useApproval as consumeApproval, type Wanted } from './approvals';
import { authorizePlatform } from './authorize';
import { checkReason, isId, openForWork, writeBoth } from './business/open';
import type { PlatformProof } from './proof';

// What businesses pay us, for the people of the platform. Nobody makes a bill paid by hand: a person
// says that a transfer is there, and the database settles it as it settles an online payment.

type Sum = { currency: string; amount: bigint };
/** One sum for each currency. Two currencies are never added together. */
function sums(rows: readonly { currency: string | null; amount: bigint }[]): Sum[] {
  const found = new Map<string, bigint>();
  for (const { currency, amount } of rows)
    if (currency && amount !== 0n) found.set(currency, (found.get(currency) ?? 0n) + amount);
  return [...found].map(([currency, amount]) => ({ currency, amount }));
}
const { zone, calendar } = placeOf('iran');
const monthStart = (day: Day) => periodDays(day, 'month', calendar).from;

/** From this amount on, two of us give money back. In the smallest unit. */
const LARGE: Record<string, bigint> = { IRR: 500_000_000n };
const isLarge = ({ total, currency }: { total: bigint; currency: string }) =>
  total >= (LARGE[currency] ?? 100_000n);

const refundWish = (id: string): Wanted => ({
  action: 'money.refund_large',
  targetType: 'PlatformInvoice',
  targetId: id,
});

export async function readMoney(scope: PlatformScope) {
  const me = await authorizePlatform(scope, 'money.view');
  const { tx } = scope;
  const now = await databaseNow(tx);
  const today = dayIn(now, zone);
  const thisMonth = monthStart(today);
  const months = Array.from({ length: 6 }, (_, i) => addMonths(thisMonth, i - 5, calendar));
  const since = startOfDay(thisMonth, zone);

  const subscriptions = await tx.subscription.findMany({
    where: {
      status: { in: ['active', 'past_due'] },
      price: { amount: { gt: 0 } },
      business: { status: { not: 'closed' } },
    },
    include: {
      price: true,
      plan: { select: { nameFa: true, nameEn: true } },
      business: { select: { name: true } },
    },
  });
  /** What comes to us: a reseller keeps its discount. */
  const net = (amount: bigint, discount: number | null) =>
    (amount * BigInt(100 - (discount ?? 0))) / 100n;
  const monthly = sums(
    subscriptions.map(({ price, discount }) => ({
      currency: price!.currency,
      amount: net(perMonth(price!), discount),
    })),
  );

  const paid = await tx.platformPayment.findMany({
    where: { status: 'verified', verifiedAt: { gte: startOfDay(months[0]!, zone) } },
    select: { businessId: true, amount: true, currency: true, verifiedAt: true },
  });
  const returned = await tx.platformInvoice.findMany({
    where: { kind: 'refund', status: 'returned', updatedAt: { gte: startOfDay(months[0]!, zone) } },
    select: { businessId: true, total: true, currency: true, updatedAt: true },
  });
  const fromResellers = await tx.resellerPayment.findMany({
    where: { status: 'confirmed', decidedAt: { gte: startOfDay(months[0]!, zone) } },
    select: { amount: true, currency: true, decidedAt: true },
  });
  // A reseller pays for all its businesses together. For one business its account tells what it owes.
  const sold = await tx.resellerEntry.findMany({
    where: {
      kind: { in: ['charge', 'item', 'unused', 'refund'] },
      forBusinessId: { not: null },
      currency: 'IRR',
      createdAt: { gte: since },
    },
    select: { forBusinessId: true, amount: true },
  });
  const flows = [
    ...fromResellers.map(({ decidedAt, ...row }) => ({ ...row, businessId: '', at: decidedAt! })),
    ...paid.map((row) => ({ ...row, at: row.verifiedAt! })),
    ...returned.map(({ total, updatedAt, ...row }) => ({ ...row, amount: -total, at: updatedAt })),
  ].map((row) => ({ ...row, month: monthStart(dayIn(row.at, zone)) }));

  // Who left this month, beside what came in each month at its beginning.
  const events = await tx.subscriptionEvent.findMany({
    where: { createdAt: { gte: since } },
    select: { businessId: true, before: true, monthly: true, currency: true },
  });
  const isLoss = ({ before, monthly: after }: { before: bigint; monthly: bigint }) =>
    before > 0n && after === 0n;
  const lost = events.filter(isLoss);
  // A price can be gone after the end, so the currency comes from an older line of the business.
  const currencyOf = new Map(
    (
      await tx.platformInvoice.findMany({
        where: { businessId: { in: lost.map(({ businessId }) => businessId) } },
        distinct: ['businessId'],
        orderBy: { id: 'desc' },
        select: { businessId: true, currency: true },
      })
    ).map((row) => [row.businessId, row.currency]),
  );
  const lostSums = sums(
    lost.map(({ businessId, before, currency }) => ({
      currency: currency ?? currencyOf.get(businessId) ?? null,
      amount: before,
    })),
  );
  // The share is of those who were there at the start. Who came and left within the month is none of them.
  const present = new Map(
    subscriptions.map(({ businessId, price, discount }) => [
      businessId,
      { currency: price!.currency, amount: net(perMonth(price!), discount) },
    ]),
  );
  const changes = new Map<string, typeof events>();
  for (const row of events)
    changes.set(row.businessId, [...(changes.get(row.businessId) ?? []), row]);
  const atStart = [...new Set([...present.keys(), ...changes.keys()])].map((businessId) => {
    const own = changes.get(businessId) ?? [];
    const is = present.get(businessId);
    const amount = own.reduce((rest, row) => rest - row.monthly + row.before, is?.amount ?? 0n);
    const currency =
      is?.currency ??
      own.find((row) => row.currency)?.currency ??
      currencyOf.get(businessId) ??
      null;
    return { currency, amount: amount > 0n ? amount : 0n, isGone: !is };
  });
  const started = sums(atStart);
  const gone = sums(atStart.filter(({ isGone }) => isGone));
  const churn = lostSums.map(({ currency, amount }) => {
    const of = (all: Sum[]) => all.find((one) => one.currency === currency)?.amount ?? 0n;
    const start = of(started);
    return {
      currency,
      amount,
      percent: start > 0n ? Number((of(gone) * 1000n) / start) / 10 : null,
    };
  });

  const named = { business: { select: { id: true, name: true } } } as const;
  const waiting = await tx.platformPayment.findMany({
    where: {
      OR: [
        { method: 'transfer', status: 'reported' },
        // The bank took the money and did not say so, or said another amount.
        {
          method: 'online',
          status: 'started',
          askedAt: { lt: new Date(now.getTime() - 3_600_000) },
        },
      ],
    },
    include: { ...named, invoice: { select: { title: true, status: true } } },
    orderBy: { id: 'asc' },
    take: 100,
  });
  const refunds = await tx.platformInvoice.findMany({
    where: { kind: 'refund', status: 'due' },
    include: { ...named, source: { select: { number: true } } },
    orderBy: { id: 'asc' },
    take: 100,
  });
  const mine = await tx.platformApproval.findMany({
    where: {
      action: 'money.refund_large',
      requestedById: me.staffId,
      status: { in: ['waiting', 'approved'] },
      expiresAt: { gt: new Date() },
    },
    select: { targetId: true, status: true },
  });
  const needsSecond = await scope.secondPersonExists();

  const costs = await scope.costs(since, now);
  const names = await tx.business.findMany({
    where: { id: { in: costs.map(({ businessId }) => businessId) } },
    select: { id: true, name: true },
  });
  return {
    now,
    since,
    canEditRules: mayPlatform(me.role, 'money.rules'),
    monthly,
    customers: subscriptions.length,
    got: sums(flows.filter(({ month }) => month === thisMonth)),
    trend: months.map((month) => ({
      month,
      sums: sums(flows.filter((row) => row.month === month)),
    })),
    lost: lost.length,
    churn,
    overdue: subscriptions
      .filter(({ status }) => status === 'past_due')
      .map(({ businessId, business, plan, price, endsAt, graceUntil, discount }) => ({
        businessId,
        name: business.name,
        plan,
        amount: net(price!.amount, discount),
        currency: price!.currency,
        endsAt,
        graceUntil,
      }))
      .toSorted((a, b) => (a.endsAt?.getTime() ?? 0) - (b.endsAt?.getTime() ?? 0)),
    waiting,
    refunds: refunds.map((row) => {
      const own = mine.find(({ targetId }) => targetId === row.id);
      const step: 'free' | 'waiting' | 'needed' =
        !isLarge(row) || !needsSecond || own?.status === 'approved'
          ? 'free'
          : own
            ? 'waiting'
            : 'needed';
      return { ...row, step };
    }),
    /** Of all businesses, also of those that the list does not show. */
    aiCost: costs.reduce((total, { cost }) => total + cost, 0n),
    costs: costs
      .map((row) => {
        // The assistants are paid in rials, see docs/DECISIONS.md. Another currency has no margin.
        const income = flows
          .filter(
            ({ businessId, month, currency }) =>
              businessId === row.businessId && month === thisMonth && currency === 'IRR',
          )
          .reduce((total, { amount }) => total + amount, 0n);
        const owed = sold
          .filter(({ forBusinessId }) => forBusinessId === row.businessId)
          .reduce((total, { amount }) => total - amount, 0n);
        return {
          ...row,
          name: names.find(({ id }) => id === row.businessId)?.name ?? '',
          income: income + owed,
          margin: income + owed - row.cost,
        };
      })
      .toSorted((a, b) => (a.margin < b.margin ? -1 : a.margin > b.margin ? 1 : 0))
      .slice(0, 100),
  };
}
export type MoneyPage = Awaited<ReturnType<typeof readMoney>>;

async function openPayment(scope: PlatformScope, id: string) {
  const row = isId(id) ? await scope.tx.platformPayment.findUnique({ where: { id } }) : null;
  if (!row) throw new AppError('not_found');
  const business = await openForWork(scope, row.businessId);
  // Read again after the lock: a colleague may have been faster.
  const fresh = await business.own.platformPayment.findUniqueOrThrow({ where: { id } });
  const isWaiting =
    (fresh.method === 'transfer' && fresh.status === 'reported') ||
    (fresh.method === 'online' && fresh.status === 'started' && fresh.askedAt !== null);
  if (!isWaiting) throw new AppError('money.over');
  return { row: fresh, business };
}

/** Somebody of ours has seen this money in our account. */
export async function confirmPayment(
  scope: PlatformScope,
  { id, receipt }: { id: string; receipt: string },
  proof?: PlatformProof,
): Promise<'paid' | 'excess'> {
  const me = await authorizePlatform(scope, 'money.confirm', proof);
  const { row, business } = await openPayment(scope, id);
  const trace = cleanLine(receipt) || row.receipt || row.reference;
  if (!trace || trace.length > 100) throw new AppError('money.receipt');
  await business.own.platformPayment.update({
    where: { id },
    data: { staffId: me.staffId },
    select: { id: true },
  });
  const what = await scope.settle(id, trace);
  if (what === 'already') throw new AppError('money.over');
  await scope.alertOwners(business.id, what === 'paid' ? 'plan_paid' : 'plan_paid_twice', {});
  await writeBoth(scope, business, {
    action: 'money.confirm',
    after: { payment: id, amount: row.amount.toString(), currency: row.currency, what },
  });
  return what;
}

/** The money is not there. The bill stays open, so the owner can pay in another way. */
export async function refusePayment(
  scope: PlatformScope,
  { id, reason: typed }: { id: string; reason: string },
  proof?: PlatformProof,
): Promise<void> {
  const me = await authorizePlatform(scope, 'money.confirm', proof);
  const reason = checkReason(typed);
  const { business } = await openPayment(scope, id);
  await business.own.platformPayment.update({
    where: { id },
    data: { status: 'failed', staffId: me.staffId, note: reason, version: { increment: 1 } },
    select: { id: true },
  });
  await scope.alertOwners(business.id, 'plan_transfer_refused', { reason });
  await writeBoth(scope, business, { action: 'money.refuse', after: { payment: id, reason } });
}

export async function askLargeRefund(
  scope: PlatformScope,
  { id, reason }: { id: string; reason: string },
  proof?: PlatformProof,
): Promise<void> {
  await authorizePlatform(scope, 'money.refund_large', proof);
  if (!isId(id) || !(await scope.tx.platformInvoice.count({ where: { id, status: 'due' } })))
    throw new AppError('not_found');
  await askApproval(scope, refundWish(id), reason, proof);
}

/** Somebody has sent the money back at the bank. Here it is only written down, with the trace. */
export async function markReturned(
  scope: PlatformScope,
  { id, trace: typed }: { id: string; trace: string },
  proof?: PlatformProof,
): Promise<void> {
  await authorizePlatform(scope, 'money.refund', proof);
  const trace = cleanLine(typed);
  if (trace.length < 4 || trace.length > 100) throw new AppError('money.receipt');
  const row = isId(id) ? await scope.tx.platformInvoice.findUnique({ where: { id } }) : null;
  if (row?.kind !== 'refund') throw new AppError('not_found');
  const approvalId = isLarge(row) ? await consumeApproval(scope, refundWish(id)) : null;
  const business = await openForWork(scope, row.businessId);
  const { count } = await business.own.platformInvoice.updateMany({
    where: { id, status: 'due' },
    data: { status: 'returned', note: trace, version: { increment: 1 } },
  });
  if (count !== 1) throw new AppError('money.over');
  await scope.alertOwners(business.id, 'plan_refunded', {});
  await writeBoth(scope, business, {
    action: 'money.refund',
    after: { invoice: id, amount: row.total.toString(), currency: row.currency, trace, approvalId },
  });
}

/** The objections of businesses to a charged unit. The words are theirs, about our work. */
export async function readDisputes(scope: PlatformScope) {
  await authorizePlatform(scope, 'dispute.view');
  return scope.tx.creditDispute.findMany({
    where: { status: 'open' },
    select: {
      id: true,
      createdAt: true,
      reason: true,
      business: { select: { id: true, name: true } },
    },
    orderBy: { id: 'asc' },
    take: 100,
  });
}

/** Yes gives the unit back to where it was taken from. Both answers reach the owner in words. */
export async function decideDispute(
  scope: PlatformScope,
  { id, yes, reason: typed }: { id: string; yes: boolean; reason: string },
  proof?: PlatformProof,
): Promise<void> {
  const me = await authorizePlatform(scope, 'dispute.decide', proof);
  const answer = checkReason(typed);
  const row = isId(id) ? await scope.tx.creditDispute.findUnique({ where: { id } }) : null;
  if (!row) throw new AppError('not_found');
  const business = await openForWork(scope, row.businessId);
  const { creditDispute, walletEntry } = business.own;
  const { count } = await creditDispute.updateMany({
    where: { id, status: 'open' },
    data: {
      status: yes ? 'accepted' : 'refused',
      answer,
      staffId: me.staffId,
      decidedAt: await databaseNow(scope.tx),
      version: { increment: 1 },
    },
  });
  if (count !== 1) throw new AppError('money.over');
  let units = 0;
  if (yes) {
    const taken = await walletEntry.groupBy({
      by: ['bucket'],
      where: { businessId: row.businessId, creditId: row.creditId },
      _sum: { units: true },
    });
    // It may be back already, because the customer wrote again in the meantime.
    for (const { bucket, _sum } of taken) {
      const back = -(_sum.units ?? 0);
      if (back <= 0) continue;
      units += back;
      await walletEntry.create({
        data: {
          businessId: row.businessId,
          kind: 'dispute',
          bucket,
          units: back,
          key: `dispute:${id}:${bucket}`,
          creditId: row.creditId,
        },
        select: { id: true },
      });
    }
  }
  await scope.alertOwners(business.id, 'credit_dispute_decided', {});
  await writeBoth(scope, business, {
    action: 'dispute.decide',
    after: { dispute: id, accepted: yes, units, reason: answer },
  });
}

/** What is for sale beside the plans, and what we promise about days. */
export async function readRules(scope: PlatformScope) {
  await authorizePlatform(scope, 'money.view');
  return {
    rules: await billingRules(scope),
    items: await scope.tx.saleItem.findMany({
      orderBy: [{ retiredAt: { sort: 'desc', nulls: 'first' } }, { id: 'asc' }],
      take: 100,
    }),
  };
}

export async function saveRules(
  scope: PlatformScope,
  typed: BillingRules,
  proof?: PlatformProof,
): Promise<void> {
  const me = await authorizePlatform(scope, 'money.rules', proof);
  const read = rulesSchema.safeParse(typed);
  if (!read.success) throw new AppError('money.rules');
  const before = await billingRules(scope);
  await scope.tx.platformSetting.upsert({
    where: { name: RULES },
    create: { name: RULES, value: read.data, updatedById: me.staffId },
    update: { value: read.data, updatedById: me.staffId },
  });
  await writePlatformAudit(scope, {
    action: 'money.rules',
    targetType: 'PlatformSetting',
    targetId: RULES,
    before,
    after: read.data,
  });
}

const itemSchema = z.strictObject({
  kind: z.enum(['credit', 'setup']),
  nameFa: z.string().max(200).transform(cleanLine).pipe(z.string().min(1).max(80)),
  nameEn: z.string().max(200).transform(cleanLine).pipe(z.string().min(1).max(80)),
  units: z.int().min(0).max(1_000_000),
  currency: z.string().refine(isCurrency),
  amount: z.bigint().positive(),
});
/** A price of a thing never changes: it is taken off the shelf, and a new one is put there. */
export async function addItem(
  scope: PlatformScope,
  typed: z.input<typeof itemSchema>,
  proof?: PlatformProof,
): Promise<string> {
  await authorizePlatform(scope, 'money.rules', proof);
  const read = itemSchema.safeParse(typed);
  if (!read.success || (read.data.kind === 'credit') !== read.data.units > 0)
    throw new AppError('money.item');
  const { id } = await scope.tx.saleItem.create({
    data: { ...read.data, region: read.data.currency === 'IRR' ? 'iran' : 'international' },
    select: { id: true },
  });
  await writePlatformAudit(scope, {
    action: 'money.item',
    targetType: 'SaleItem',
    targetId: id,
    after: { ...read.data, amount: read.data.amount.toString() },
  });
  return id;
}

/** Nobody can buy it any more. A bill that waits can still be paid. */
export async function retireItem(
  scope: PlatformScope,
  id: string,
  proof?: PlatformProof,
): Promise<void> {
  await authorizePlatform(scope, 'money.rules', proof);
  if (!isId(id)) throw new AppError('not_found');
  const { count } = await scope.tx.saleItem.updateMany({
    where: { id, retiredAt: null },
    data: { retiredAt: await databaseNow(scope.tx) },
  });
  if (count !== 1) throw new AppError('not_found');
  await writePlatformAudit(scope, {
    action: 'money.item_retire',
    targetType: 'SaleItem',
    targetId: id,
  });
}
