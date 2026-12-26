import type { PlatformScope, Region } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { perMonth } from '@/lib/billing/rules';
import { isLimitName, MAX_LIMIT } from '@/lib/plans/limits';
import { authorizePlatform } from '@/lib/platform/authorize';
import type { PlatformProof } from '@/lib/platform/proof';
import { checkReason, isId, openUnlessClosed, writeBoth, type Outcome } from './open';

export const SUBSCRIPTION_STATUSES = ['trial', 'active', 'past_due', 'ended'] as const;
export type SubscriptionState = (typeof SUBSCRIPTION_STATUSES)[number];
/** `keep`: the price that was agreed before. `none`: no price is agreed. */
export const PRICE_CHOICES = ['keep', 'month', 'year', 'none'] as const;
export type PriceChoice = (typeof PRICE_CHOICES)[number];

export type PlanChange = {
  planId: string;
  price: PriceChoice;
  /** Empty: as it is. An ended one becomes active again. */
  status?: SubscriptionState;
  /** null: no end. Left out: as it is. */
  endsAt?: Date | null;
};

/** The price of a plan from now on, by the clock of the database. */
async function priceNow(
  { tx }: PlatformScope,
  { planId, region, period }: { planId: string; region: Region; period: 'month' | 'year' },
): Promise<string> {
  const [row] = await tx.$queryRaw<{ id: string }[]>`
    select "id"::text from "PlanPrice"
    where "planId" = ${planId}::uuid and "region"::text = ${region} and "period"::text = ${period}
      and "validFrom" <= clock_timestamp()
    order by "validFrom" desc, "id" desc limit 1`;
  if (!row) throw new AppError('plan.no_price');
  return row.id;
}

/** What a subscription brings in a month. A trial and an ended one bring nothing. */
async function worth({ tx }: PlatformScope, priceId: string | null, status: SubscriptionState) {
  const price = priceId ? await tx.planPrice.findUnique({ where: { id: priceId } }) : null;
  const pays = status === 'active' || status === 'past_due';
  return { currency: price?.currency ?? null, monthly: price && pays ? perMonth(price) : 0n };
}

/** The work itself, also for a mass action. Whoever calls it has asked for the right. */
export async function changePlanOne(
  scope: PlatformScope,
  id: string,
  change: PlanChange,
  reason: string,
): Promise<Outcome> {
  const business = await openUnlessClosed(scope, id);
  const { own } = business;
  const now = await own.subscription.findUnique({
    where: { businessId: id },
    include: { plan: { select: { code: true } } },
  });
  if (!now) throw new AppError('business.no_subscription');
  const plan = isId(change.planId)
    ? await scope.tx.plan.findUnique({ where: { id: change.planId } })
    : null;
  if (!plan) throw new AppError('plan.unknown');
  const isOther = plan.id !== now.planId;
  // Who has a retired plan keeps it. Nobody else gets it.
  if (isOther && plan.retiredAt) throw new AppError('plan.retired');
  if (isOther && change.price === 'keep') throw new AppError('plan.price_choice');

  const { price } = change;
  const planPriceId =
    price === 'keep'
      ? now.planPriceId
      : price === 'none'
        ? null
        : await priceNow(scope, { planId: plan.id, region: business.region, period: price });
  const comesBack = !change.status && now.status === 'ended';
  const status = change.status ?? (comesBack ? 'active' : now.status);
  const endsAt = change.endsAt !== undefined ? change.endsAt : comesBack ? null : now.endsAt;
  if (status === 'trial' && change.status && (!endsAt || endsAt <= new Date())) {
    throw new AppError('plan.trial_end');
  }
  const isSame =
    !isOther &&
    planPriceId === now.planPriceId &&
    status === now.status &&
    endsAt?.getTime() === now.endsAt?.getTime();
  if (isSame) return 'skipped';

  const isNew = isOther || planPriceId !== now.planPriceId;
  await own.subscription.update({
    where: { businessId: id },
    data: {
      planId: plan.id,
      planPriceId,
      status,
      endsAt,
      ...(isNew && {
        startedAt: new Date(),
        nextPriceId: null,
        cancelledAt: null,
        pauseMonths: null,
      }),
      ...(status !== 'past_due' && { graceUntil: null }),
      ...(status !== 'ended' && { pausedUntil: null }),
    },
    select: { id: true },
  });
  // The bills of the old plan ask for the wrong money. What somebody has reported or is paying now
  // stays: the database gives money that comes too late back.
  if (isNew)
    await own.platformInvoice.updateMany({
      where: { businessId: id, kind: 'plan', status: 'open' },
      data: { status: 'void', version: { increment: 1 } },
    });
  const [before, monthly] = [
    await worth(scope, now.planPriceId, now.status),
    await worth(scope, planPriceId, status),
  ];
  await own.subscriptionEvent.create({
    data: {
      businessId: id,
      kind: 'staff',
      planId: plan.id,
      before: before.monthly,
      monthly: monthly.monthly,
      currency: monthly.currency ?? before.currency,
      reason,
    },
  });
  await scope.fitPlan();
  if (isOther) await scope.alertOwners(id, 'plan_changed', { plan: plan.nameFa });
  await writeBoth(scope, business, {
    action: 'business.plan',
    before: {
      plan: now.plan.code,
      planPriceId: now.planPriceId,
      status: now.status,
      endsAt: now.endsAt,
    },
    after: { plan: plan.code, planPriceId, status, endsAt, reason },
  });
  return 'done';
}

export async function changePlan(
  scope: PlatformScope,
  { id, reason, ...change }: PlanChange & { id: string; reason: string },
  proof?: PlatformProof,
): Promise<void> {
  await authorizePlatform(scope, 'business.plan', proof);
  if ((await changePlanOne(scope, id, change, checkReason(reason))) === 'skipped') {
    throw new AppError('business.already');
  }
}

/** `value` null: without a limit. Left out: the limit of the plan counts again. */
export type LimitChange = { name: string; value?: number | null };

export function checkLimitValue(value: number | null | undefined) {
  if (typeof value !== 'number') return;
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_LIMIT) {
    throw new AppError('plan.limit_value');
  }
}

/** The work itself, also for a mass action. Whoever calls it has asked for the right. */
export async function setLimitOne(
  scope: PlatformScope,
  id: string,
  { name, value }: LimitChange,
  reason: string,
): Promise<Outcome> {
  if (!isLimitName(name)) throw new AppError('plan.limit_unknown');
  checkLimitValue(value);
  const business = await openUnlessClosed(scope, id);
  const { subscriptionLimit } = business.own;
  const where = { businessId_name: { businessId: id, name } };
  const now = await subscriptionLimit.findUnique({ where });
  if (now ? now.value === value : value === undefined) return 'skipped';
  if (value === undefined) await subscriptionLimit.delete({ where });
  else {
    await subscriptionLimit.upsert({
      where,
      create: { businessId: id, name, value },
      update: { value },
    });
  }
  await scope.fitPlan();
  // In a log, null alone could mean two things.
  const words = (own: boolean, limit?: number | null) => ({
    limit: name,
    source: own ? 'own' : 'plan',
    ...(own && { value: limit ?? 'none' }),
  });
  await writeBoth(scope, business, {
    action: 'business.limits',
    before: words(Boolean(now), now?.value),
    after: { ...words(value !== undefined, value), reason },
  });
  return 'done';
}

export async function setLimit(
  scope: PlatformScope,
  { id, reason, ...change }: LimitChange & { id: string; reason: string },
  proof?: PlatformProof,
): Promise<void> {
  await authorizePlatform(scope, 'business.limits', proof);
  if ((await setLimitOne(scope, id, change, checkReason(reason))) === 'skipped') {
    throw new AppError('business.already');
  }
}
