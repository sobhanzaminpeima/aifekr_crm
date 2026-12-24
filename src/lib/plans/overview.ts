import { authorize } from '@/lib/access';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { isCurrency } from '@/lib/money/currency';
import { money, type Money } from '@/lib/money/money';
import { currentPlan } from './current';
import { limitOf } from './limits';

type Period = 'month' | 'year';
type PriceRow = { planId: string; period: Period; amount: bigint; currency: string };

function moneyOf({ amount, currency }: Pick<PriceRow, 'amount' | 'currency'>): Money {
  if (!isCurrency(currency)) throw new AppError('plan.unknown_currency');
  return money(amount, currency);
}

/** The plan of the business with its limits, and all plans that are offered in its region. */
export async function planOverview(scope: TenantScope) {
  await authorize(scope, 'subscription.view');
  const { tx, businessId } = scope;
  const { planId } = await currentPlan(scope);
  const { region } = await tx.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { region: true },
  });
  const plans = await tx.plan.findMany({
    where: { OR: [{ retiredAt: null }, { id: planId }] },
    orderBy: { position: 'asc' },
    include: { limits: true, modules: true },
  });
  // By the clock of the database, which also wrote the times.
  const prices = await tx.$queryRaw<PriceRow[]>`
    select distinct on ("planId", "period")
      "planId"::text, "period"::text, "amount", "currency"
    from "PlanPrice"
    where "region"::text = ${region} and "validFrom" <= clock_timestamp()
    order by "planId", "period", "validFrom" desc, "id" desc`;
  const priceOf = (id: string, period: Period) => {
    const row = prices.find((price) => price.planId === id && price.period === period);
    return row ? moneyOf(row) : null;
  };
  const subscription = await tx.subscription.findUnique({
    where: { businessId },
    include: { price: true },
  });
  // An ended subscription says nothing about the plan that counts now.
  const now = subscription?.planId === planId ? subscription : null;
  return {
    region,
    status: now?.status ?? 'active',
    endsAt: now?.endsAt ?? null,
    /** Agreed at the start; a later price of the plan does not change it. */
    agreed: now?.price ? { period: now.price.period, price: moneyOf(now.price) } : null,
    users: {
      count: await tx.membership.count({ where: { status: 'active' } }),
      limit: await limitOf(scope, 'users'),
    },
    plans: plans.map((plan) => ({
      id: plan.id,
      nameFa: plan.nameFa,
      nameEn: plan.nameEn,
      isCurrent: plan.id === planId,
      month: priceOf(plan.id, 'month'),
      year: priceOf(plan.id, 'year'),
      // null: without a limit. A plan without the row allows nobody, as in limitOf().
      users: (plan.limits.find(({ name }) => name === 'users') ?? { value: 0 }).value,
      modules: plan.modules.map(({ module }) => module),
    })),
  };
}
export type PlanOverview = Awaited<ReturnType<typeof planOverview>>;
