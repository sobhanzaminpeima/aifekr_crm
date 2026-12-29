import { authorize } from '@/lib/access';
import { billingRules } from '@/lib/billing/rules';
import { database, type PublicClient, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { isCurrency } from '@/lib/money/currency';
import { money, type Money } from '@/lib/money/money';
import { currentPlan } from './current';
import { limitOf } from './limits';

type Period = 'month' | 'year';
type PriceRow = { id: string; planId: string; period: Period; amount: bigint; currency: string };

function moneyOf({ amount, currency }: Pick<PriceRow, 'amount' | 'currency'>): Money {
  if (!isCurrency(currency)) throw new AppError('plan.unknown_currency');
  return money(amount, currency);
}

/** By the clock of the database, which also wrote the times. */
const pricesNow = ({ $queryRaw }: Pick<PublicClient, '$queryRaw'>, region: string) =>
  $queryRaw<PriceRow[]>`
    select distinct on ("planId", "period")
      "id"::text, "planId"::text, "period"::text, "amount", "currency"
    from "PlanPrice"
    where "region"::text = ${region} and "validFrom" <= clock_timestamp()
    order by "planId", "period", "validFrom" desc, "id" desc`;

/** For the page that everybody can read: what is offered now, and what we promise about money. */
export const publicOffers = (region: 'iran' | 'international') =>
  database().withPublic(async (tx) => {
    const prices = await pricesNow(tx, region);
    const priceOf = (id: string, period: Period) => {
      const row = prices.find((price) => price.planId === id && price.period === period);
      return row ? moneyOf(row) : null;
    };
    const plans = await tx.plan.findMany({
      where: { retiredAt: null },
      orderBy: { position: 'asc' },
      include: { limits: true, modules: true },
    });
    const items = await tx.saleItem.findMany({
      where: { region, kind: 'credit', retiredAt: null },
      orderBy: { units: 'asc' },
    });
    return {
      rules: await billingRules({ tx }),
      items: items.map((item) => ({ ...item, price: moneyOf(item) })),
      plans: plans.map((plan) => ({
        id: plan.id,
        nameFa: plan.nameFa,
        nameEn: plan.nameEn,
        month: priceOf(plan.id, 'month'),
        year: priceOf(plan.id, 'year'),
        limits: Object.fromEntries(plan.limits.map(({ name, value }) => [name, value])),
        users: (plan.limits.find(({ name }) => name === 'users') ?? { value: 0 }).value,
        modules: plan.modules.map(({ module }) => module),
      })),
    };
  });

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
  const prices = await pricesNow(tx, region);
  const rowOf = (id: string, period: Period) =>
    prices.find((price) => price.planId === id && price.period === period);
  const priceOf = (id: string, period: Period) => {
    const row = rowOf(id, period);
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
      isRetired: plan.retiredAt !== null,
      month: priceOf(plan.id, 'month'),
      year: priceOf(plan.id, 'year'),
      /** What somebody chooses is a price, so that nobody pays another one than the one that was shown. */
      priceIds: { month: rowOf(plan.id, 'month')?.id, year: rowOf(plan.id, 'year')?.id },
      limits: Object.fromEntries(plan.limits.map(({ name, value }) => [name, value])),
      // null: without a limit. A plan without the row allows nobody, as in limitOf().
      users: (plan.limits.find(({ name }) => name === 'users') ?? { value: 0 }).value,
      modules: plan.modules.map(({ module }) => module),
    })),
  };
}
export type PlanOverview = Awaited<ReturnType<typeof planOverview>>;
