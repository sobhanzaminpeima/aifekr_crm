import { z } from 'zod';
import { raiseAlert, type Alerts } from '@/lib/alerts';
import { writeAudit } from '@/lib/audit';
import { lockBusiness } from '@/lib/business/lock';
import type { Prisma, TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { isCurrency, money, type Money } from '@/lib/money';
import { ownersOf } from '@/lib/pilot/owners';
import { startReading, startWork } from '@/lib/staff/work';
import { dayIn } from '@/lib/time';
import { toLatinDigits } from '@/lib/text/digits';
import { cleanText } from '@/lib/text/normalize';
import { providerOf, renewByReseller, requireDirect } from '@/lib/resellers/provider';
import { billingRules, isAtOnce, periodEnd, placeOfBusiness, type Offer } from './rules';

// The subscription of a business with us. This file only makes open invoices and writes down wishes.
// The plan itself changes inside the database, when time passes or money has come.

const DAY = 86_400_000;

export const cost = (amount: bigint, currency: string): Money => {
  if (!isCurrency(currency)) throw new AppError('plan.unknown_currency');
  return money(amount, currency);
};

/** The start of this transaction: the database compares with exactly this moment. */
async function moment({ tx }: TenantScope): Promise<Date> {
  const [row] = await tx.$queryRaw<[{ now: Date }]>`select now()::timestamptz(3) as now`;
  return row.now;
}
const unusedOf = async ({ tx }: TenantScope): Promise<bigint> =>
  (await tx.$queryRaw<[{ value: bigint }]>`select billing_unused() as value`)[0].value;

export const subscriptionOf = ({ tx, businessId }: TenantScope) =>
  tx.subscription.findUniqueOrThrow({
    where: { businessId },
    include: { price: true, plan: true },
  });
type Subscription = Awaited<ReturnType<typeof subscriptionOf>>;

const isRunning = ({ status, endsAt }: Subscription, now: Date) =>
  status === 'active' || status === 'past_due' || (status === 'trial' && !!endsAt && endsAt > now);
const isPaid = ({ status }: Subscription) => status === 'active' || status === 'past_due';

/** A price that this business can take now: of an offered plan, or the one that it agreed to. */
async function offer(s: TenantScope, sub: Subscription, priceId: string) {
  if (!z.uuid().safeParse(priceId).success) throw new AppError('not_found');
  const { region } = await placeOfBusiness(s);
  const price = await s.tx.planPrice.findFirst({
    where: { id: priceId, region },
    include: { plan: true },
  });
  if (!price) throw new AppError('not_found');
  if (price.id === sub.planPriceId) return price;
  const [latest] = await s.tx.$queryRaw<{ id: string }[]>`
    select "id"::text from "PlanPrice" where "planId" = ${price.planId}::uuid
      and "region"::text = ${region} and "period"::text = ${price.period}
      and "validFrom" <= clock_timestamp() order by "validFrom" desc, "id" desc limit 1`;
  if (latest?.id !== price.id || price.plan.retiredAt) throw new AppError('billing.price_changed');
  return price;
}
type Price = Awaited<ReturnType<typeof offer>>;

/** Also what somebody is paying right now: that money then goes back by the database. */
export const dropOpen = ({ tx }: TenantScope) =>
  tx.platformInvoice.updateMany({
    where: { kind: 'plan', status: 'open' },
    data: { status: 'void', version: { increment: 1 } },
  });
/** Money for the open invoice is on its way: nobody may take the invoice away now. */
async function nothingOnItsWay({ tx }: TenantScope): Promise<void> {
  const found = await tx.platformPayment.count({
    where: {
      invoice: { kind: 'plan', status: 'open' },
      OR: [{ status: 'reported' }, { status: 'started', askedAt: { not: null } }],
    },
  });
  if (found > 0) throw new AppError('billing.payment_waits');
}

type Cut = { id: string; percent: number };
const lower = (amount: bigint, cut: Cut | null) =>
  cut ? amount - (amount * BigInt(cut.percent)) / 100n : amount;
/** A code lowers only the first invoice of a business. Every refusal gives the same answer. */
async function cutOf({ tx }: TenantScope, code: string, planId: string): Promise<Cut> {
  const clean = toLatinDigits(code).replace(/[\s-]/g, '').slice(0, 40);
  const [cut] = await tx.$queryRaw<Cut[]>`
    select id::text, percent from coupon_of(${clean}, ${planId}::uuid)`;
  if (!cut) throw new AppError('billing.coupon');
  return cut;
}

type Period = { start: Date; end: Date; credit: bigint; key: string; dueAt: Date };
async function writeInvoice(s: TenantScope, price: Price, period: Period, cut: Cut | null = null) {
  const place = await placeOfBusiness(s);
  const subtotal = lower(price.amount, cut);
  return s.tx.platformInvoice.create({
    data: {
      businessId: s.businessId,
      kind: 'plan',
      status: 'open',
      key: period.key,
      planId: price.planId,
      planPriceId: price.id,
      couponId: cut?.id ?? null,
      title: {
        fa: price.plan.nameFa,
        en: price.plan.nameEn,
        period: price.period,
        ...(cut && { percent: cut.percent }),
      },
      buyer: { name: place.name },
      periodStart: period.start,
      periodEnd: period.end,
      subtotal,
      credit: period.credit,
      total: subtotal - period.credit,
      currency: price.currency,
      dueAt: period.dueAt,
    },
  });
}

/** What a choice means, before anybody presses anything. */
export async function preview(s: TenantScope, priceId: string, code = '') {
  await requireDirect(s);
  const sub = await subscriptionOf(s);
  const price = await offer(s, sub, priceId);
  const now = await moment(s);
  const place = await placeOfBusiness(s);
  if (price.amount <= 0n) throw new AppError('billing.free_is_cancel');
  const paid = isPaid(sub) && sub.price && sub.price.amount > 0n ? (sub.price as Offer) : null;
  const isSame = paid !== null && sub.planPriceId === price.id;
  // Time that a reseller was paid for has no value with us that could be given back. It stays, and the
  // new plan begins after it.
  const isFromReseller =
    paid !== null &&
    sub.endsAt !== null &&
    sub.endsAt > now &&
    (await s.tx.businessMove.count({ where: { state: 'done', fromId: { not: null } } })) > 0 &&
    (await s.tx.platformInvoice.count({
      where: { kind: 'plan', status: 'paid', endedAt: null, periodStart: { lte: now } },
    })) === 0;
  const atOnce = !isSame && !isFromReseller && isAtOnce(paid, price);
  if (code && !atOnce) throw new AppError('billing.coupon');
  const cut = code ? await cutOf(s, code, price.planId) : null;
  const amount = lower(price.amount, cut);
  const unused = await unusedOf(s);
  const extra =
    sub.status === 'trial' && sub.endsAt && sub.endsAt > now
      ? sub.endsAt.getTime() - now.getTime()
      : 0;
  const end = new Date(periodEnd(now, price.period, place).getTime() + extra);
  return {
    sub,
    price,
    now,
    place,
    isSame,
    atOnce,
    /** A larger rest than the new price: the change waits, or a longer period fits. */
    tooMuchLeft: atOnce && unused >= amount,
    credit: atOnce ? unused : 0n,
    cut,
    total: atOnce ? amount - unused : amount,
    start: atOnce ? now : (sub.endsAt ?? now),
    end,
  };
}

/** Orders a plan: an open invoice at once, or a wish for the end of what is paid. */
export async function choosePlan(s: TenantScope, priceId: string, code = '') {
  await startWork(s, 'subscription.change');
  await requireDirect(s);
  const found = await preview(s, priceId, code);
  const { sub, price, now } = found;
  if (found.isSame && !sub.nextPriceId && !sub.cancelledAt && !sub.pauseMonths)
    throw new AppError('billing.same');
  await nothingOnItsWay(s);
  await dropOpen(s);
  if (found.isSame || !found.atOnce) {
    // Already paid for the time after: that stays, and the wish would be lost.
    const ahead = await s.tx.platformInvoice.count({
      where: { kind: 'plan', status: 'paid', endedAt: null, periodStart: { gt: now } },
    });
    if (ahead > 0 && !found.isSame) throw new AppError('billing.paid_ahead');
    await s.tx.subscription.updateMany({
      where: { businessId: s.businessId },
      data: { nextPriceId: found.isSame ? null : price.id, cancelledAt: null, pauseMonths: null },
    });
    await writeAudit(s, {
      action: 'billing.change',
      targetType: 'Subscription',
      targetId: sub.id,
      after: { planPriceId: price.id, at: sub.endsAt },
    });
    return { kind: 'later' as const, at: sub.endsAt };
  }
  if (found.tooMuchLeft) throw new AppError('billing.too_much_left');
  const invoice = await writeInvoice(
    s,
    price,
    {
      start: now,
      end: found.end,
      credit: found.credit,
      key: `buy:${crypto.randomUUID()}`,
      dueAt: new Date(now.getTime() + DAY),
    },
    found.cut,
  );
  await writeAudit(s, {
    action: 'billing.order',
    targetType: 'PlatformInvoice',
    targetId: invoice.id,
    after: {
      planPriceId: price.id,
      total: String(invoice.total),
      ...(found.cut && { couponId: found.cut.id }),
    },
  });
  return { kind: 'invoice' as const, id: invoice.id };
}

/** Credits, or work of ours such as the setup. */
export async function buyItem(s: TenantScope, itemId: string) {
  await startWork(s, 'subscription.change');
  await requireDirect(s);
  const { region, name } = await placeOfBusiness(s);
  if (!z.uuid().safeParse(itemId).success) throw new AppError('not_found');
  const item = await s.tx.saleItem.findFirst({ where: { id: itemId, region, retiredAt: null } });
  if (!item) throw new AppError('not_found');
  const now = await moment(s);
  // Pressing twice leads to the same invoice.
  const was = await s.tx.platformInvoice.findFirst({
    where: { kind: 'item', status: 'open', itemId, dueAt: { gt: now }, total: item.amount },
    select: { id: true },
  });
  if (was) return was;
  const { id } = await s.tx.platformInvoice.create({
    data: {
      businessId: s.businessId,
      kind: 'item',
      status: 'open',
      key: `item:${crypto.randomUUID()}`,
      itemId,
      units: item.units,
      title: { fa: item.nameFa, en: item.nameEn },
      buyer: { name },
      subtotal: item.amount,
      total: item.amount,
      currency: item.currency,
      dueAt: new Date(now.getTime() + 3 * DAY),
    },
    select: { id: true },
  });
  await writeAudit(s, {
    action: 'billing.order',
    targetType: 'PlatformInvoice',
    targetId: id,
    after: { itemId, total: String(item.amount) },
  });
  return { id };
}

export async function startTrial(s: TenantScope, planId: string): Promise<Date> {
  await startWork(s, 'subscription.change');
  await requireDirect(s);
  if (!z.uuid().safeParse(planId).success) throw new AppError('not_found');
  const [row] = await s.tx.$queryRaw<[{ ends: Date | null }]>`
    select start_trial(${planId}::uuid) as ends`;
  if (!row.ends) throw new AppError('billing.no_trial');
  await writeAudit(s, {
    action: 'billing.trial',
    targetType: 'Subscription',
    targetId: s.businessId,
    after: { planId, endsAt: row.ends },
  });
  return row.ends;
}

export const LEAVE_REASONS = ['price', 'missing', 'hard', 'closed', 'other'] as const;
const leaveInput = z.strictObject({
  reason: z.enum(LEAVE_REASONS).optional(),
  text: z.string().optional(),
});
/** Cancels at once. Everything works until the last paid day, and nobody has to say why. */
export async function cancelPlan(s: TenantScope, raw: z.input<typeof leaveInput> = {}) {
  await startWork(s, 'subscription.change');
  const { reason, text } = leaveInput.parse(raw);
  const sub = await subscriptionOf(s);
  const now = await moment(s);
  if (!isRunning(sub, now) || sub.plan.isDefault) throw new AppError('billing.nothing_to_end');
  if (sub.cancelledAt) throw new AppError('billing.already_cancelled');
  // Money on its way stops nobody from leaving. It finds no open invoice and is given back.
  await dropOpen(s);
  await s.tx.subscription.updateMany({
    where: { businessId: s.businessId },
    data: { cancelledAt: now, nextPriceId: null, pauseMonths: null },
  });
  await writeAudit(s, {
    action: 'billing.cancel',
    targetType: 'Subscription',
    targetId: sub.id,
    after: {
      reason: reason ?? null,
      text: cleanText(text ?? '').slice(0, 500),
      lastDay: sub.endsAt,
    },
  });
  // Without an end, or in the days after it, nothing is paid any more: it is over now.
  if (!sub.endsAt || sub.endsAt <= now) await passTime(s);
  return { lastDay: sub.endsAt };
}

/** Takes back a cancellation, a pause or a planned change. */
export async function keepPlan(s: TenantScope): Promise<void> {
  await startWork(s, 'subscription.change');
  const sub = await subscriptionOf(s);
  if (!isRunning(sub, await moment(s)) || !(sub.cancelledAt || sub.pauseMonths || sub.nextPriceId))
    throw new AppError('billing.same');
  await nothingOnItsWay(s);
  await dropOpen(s);
  await s.tx.subscription.updateMany({
    where: { businessId: s.businessId },
    data: { cancelledAt: null, pauseMonths: null, nextPriceId: null },
  });
  await writeAudit(s, { action: 'billing.keep', targetType: 'Subscription', targetId: sub.id });
}

/** One to three months of rest after the paid time, with the same price afterwards. */
export async function pausePlan(s: TenantScope, months: number): Promise<void> {
  await startWork(s, 'subscription.change');
  await requireDirect(s);
  if (![1, 2, 3].includes(months)) throw new AppError('billing.pause_months');
  const sub = await subscriptionOf(s);
  if (sub.status !== 'active' || !sub.price || sub.price.amount <= 0n)
    throw new AppError('billing.nothing_to_end');
  await nothingOnItsWay(s);
  await dropOpen(s);
  await s.tx.subscription.updateMany({
    where: { businessId: s.businessId },
    data: { pauseMonths: months, cancelledAt: null, nextPriceId: null },
  });
  await writeAudit(s, {
    action: 'billing.pause',
    targetType: 'Subscription',
    targetId: sub.id,
    after: { months },
  });
}

/** The money back, within the days that we promise. A plan that has begun ends at once. */
export async function refundPlan(s: TenantScope, invoiceId: string): Promise<void> {
  await startWork(s, 'subscription.change');
  if (!z.uuid().safeParse(invoiceId).success) throw new AppError('not_found');
  await nothingOnItsWay(s);
  const [row] = await s.tx.$queryRaw<[{ id: string | null }]>`
    select billing_refund(${invoiceId}::uuid)::text as id`;
  if (!row.id) throw new AppError('billing.no_refund');
  await writeAudit(s, {
    action: 'billing.refund',
    targetType: 'PlatformInvoice',
    targetId: row.id,
    after: { invoiceId },
  });
}

/** Above the number of a smaller plan: who works, and who only looks. */
export async function swapSeat(s: TenantScope, out: string, into: string): Promise<void> {
  await startWork(s, 'subscription.change');
  const [row] = await s.tx.$queryRaw<[{ done: boolean }]>`
    select swap_seat(${out}::uuid, ${into}::uuid) as done`;
  if (!row.done) throw new AppError('not_found');
  await writeAudit(s, {
    action: 'billing.seat',
    targetType: 'Membership',
    targetId: into,
    after: { viewOnly: out },
  });
}

async function tellOwners<Kind extends keyof Alerts>(
  s: TenantScope,
  kind: Kind,
  data: Alerts[Kind],
) {
  for (const owner of await ownersOf(s)) await raiseAlert(s, owner, kind, data);
}

const SAID = {
  trial_end: 'plan_trial_over',
  past_due: 'plan_unpaid',
  unpaid: 'plan_ended',
  cancelled: 'plan_ended',
  pause: 'plan_paused',
  pause_over: 'plan_pause_over',
} as const satisfies Record<string, keyof Alerts>;

/** What time does: a trial ends, a paid time ends, a pause is over. Safe at any moment. */
export async function passTime(s: TenantScope): Promise<string | null> {
  if ((await renewByReseller(s)) === 'done') return 'renewed';
  const [row] = await s.tx.$queryRaw<[{ what: string | null }]>`select billing_day() as what`;
  const { what } = row;
  if (!what) return null;
  const { name } = await placeOfBusiness(s);
  if (Object.hasOwn(SAID, what))
    await tellOwners(s, SAID[what as keyof typeof SAID], { business: name });
  await writeAudit(s, {
    action: 'billing.state',
    targetType: 'Subscription',
    targetId: s.businessId,
    after: { what },
  });
  return what;
}

/** The invoice for the time after this one, some days before its end, at the agreed price. */
export async function prepareRenewal(s: TenantScope): Promise<string | null> {
  await lockBusiness(s);
  const sub = await s.tx.subscription.findUnique({
    where: { businessId: s.businessId },
    include: { price: true },
  });
  const now = await moment(s);
  if (!sub?.endsAt || !sub.price || sub.cancelledAt || sub.pauseMonths) return null;
  if (sub.status !== 'active' && sub.status !== 'past_due') return null;
  if (await providerOf(s)) return null;
  const { noticeDays, graceDays } = await billingRules(s);
  if (sub.endsAt.getTime() - now.getTime() > noticeDays * DAY) return null;
  const key = `renew:${sub.endsAt.toISOString()}`;
  const there = await s.tx.platformInvoice.findMany({
    where: { kind: 'plan', OR: [{ key: { startsWith: key } }, { status: 'open' }] },
    select: { status: true, key: true, endedAt: true },
  });
  // A paid one whose money went back does not count.
  if (there.some(({ status, endedAt }) => status === 'open' || (status === 'paid' && !endedAt)))
    return null;
  const priceOf = (id: string) =>
    s.tx.planPrice.findUniqueOrThrow({ where: { id }, include: { plan: true } });
  let price = await priceOf(sub.nextPriceId ?? sub.price.id);
  if (price.planId !== sub.planId && price.plan.retiredAt) {
    // We do not sell the wished plan any more. The present one goes on, and the owner may choose.
    await s.tx.subscription.updateMany({
      where: { businessId: s.businessId },
      data: { nextPriceId: null },
    });
    await tellOwners(s, 'plan_wish_gone', {
      business: (await placeOfBusiness(s)).name,
      plan: price.plan.nameFa,
    });
    price = await priceOf(sub.price.id);
  }
  if (price.amount <= 0n) return null;
  const place = await placeOfBusiness(s);
  const invoice = await writeInvoice(s, await current(s, price), {
    start: sub.endsAt,
    end: periodEnd(sub.endsAt, price.period, place),
    credit: 0n,
    key: `${key}:${there.length}`,
    dueAt: new Date(sub.endsAt.getTime() + graceDays * DAY),
  });
  await tellOwners(s, 'plan_renewal', {
    business: place.name,
    day: dayIn(sub.endsAt, place.zone),
    amount: String(price.amount),
    currency: price.currency,
  });
  return invoice.id;
}
/** A price that was wished for and is not offered any more: the present one of the same plan. */
async function current(s: TenantScope, price: Price): Promise<Price> {
  const sub = await subscriptionOf(s);
  if (price.id === sub.planPriceId) return price;
  const [latest] = await s.tx.$queryRaw<{ id: string }[]>`
    select "id"::text from "PlanPrice" where "planId" = ${price.planId}::uuid
      and "region"::text = ${price.region} and "period"::text = ${price.period}
      and "validFrom" <= clock_timestamp() order by "validFrom" desc, "id" desc limit 1`;
  return s.tx.planPrice.findUniqueOrThrow({
    where: { id: latest?.id ?? price.id },
    include: { plan: true },
  });
}

/** Everything about money with us, for the page of the plan. */
export async function billingOverview(s: TenantScope) {
  await startReading(s, 'subscription.view');
  const { region } = await placeOfBusiness(s);
  // A customer of a reseller buys nothing here.
  const isDirect = !(await providerOf(s));
  const sub = await s.tx.subscription.findUnique({
    where: { businessId: s.businessId },
    include: { price: true, plan: true },
  });
  const now = await moment(s);
  const rules = await billingRules(s);
  const invoices = await s.tx.platformInvoice.findMany({
    where: { NOT: { status: 'void' } } satisfies Prisma.PlatformInvoiceWhereInput,
    include: { payments: { orderBy: { id: 'desc' } } },
    orderBy: { id: 'desc' },
    take: 50,
  });
  const next = sub?.nextPriceId
    ? await s.tx.planPrice.findUnique({ where: { id: sub.nextPriceId }, include: { plan: true } })
    : null;
  const paidUntil = invoices
    .filter((one) => one.kind === 'plan' && one.status === 'paid' && !one.endedAt)
    .reduce<Date | null>(
      (last, { periodEnd }) => (!last || periodEnd! > last ? periodEnd : last),
      null,
    );
  const lastRefund = invoices.find((one) => one.kind === 'refund' && one.key.startsWith('refund:'));
  const live = invoices.filter(
    (one) => one.kind === 'plan' && one.status === 'paid' && !one.endedAt && one.periodEnd! > now,
  );
  const last = lastRefund
    ? undefined
    : live.find(({ paidAt }) => paidAt!.getTime() > now.getTime() - rules.refundDays * DAY);
  const refundable = last
    ? {
        id: last.id,
        currency: last.currency,
        /** The same sum as in billing_refund(). */
        amount: live
          .filter(({ periodStart }) => periodStart! >= last.periodStart!)
          .reduce((sum, { subtotal }) => sum + subtotal, 0n),
        /** Only the time after this one: the plan goes on until its end. */
        isAhead: last.periodStart! > now,
      }
    : null;
  return {
    sub,
    next,
    rules,
    now,
    invoices,
    refundable,
    lastDay: paidUntil && sub?.endsAt && paidUntil > sub.endsAt ? paidUntil : (sub?.endsAt ?? null),
    isRunning: sub ? isRunning(sub, now) && !sub.plan.isDefault : false,
    /** False: a reseller serves this business, and sells to it. */
    isDirect,
    items: isDirect
      ? await s.tx.saleItem.findMany({
          where: { region, retiredAt: null },
          orderBy: { amount: 'asc' },
        })
      : [],
    canTry:
      isDirect &&
      !!sub &&
      !sub.trialUsedAt &&
      !sub.planPriceId &&
      (sub.plan.isDefault || sub.status === 'ended') &&
      !invoices.some((one) => one.kind === 'plan' && one.status === 'paid'),
  };
}
