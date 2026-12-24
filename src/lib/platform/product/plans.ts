import { writePlatformAudit } from '@/lib/audit';
import { isModule } from '@/lib/business/modules';
import type { PlatformScope, Region } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { isCurrency, type CurrencyCode } from '@/lib/money/currency';
import { money, type Money } from '@/lib/money/money';
import { LIMITS, type LimitName } from '@/lib/plans/limits';
import { mayPlatform } from '@/lib/platform/actions';
import { authorizePlatform } from '@/lib/platform/authorize';
import type { PlatformProof } from '@/lib/platform/proof';
import { historyOf } from '@/lib/platform/business/look';
import { isId } from '@/lib/platform/business/open';
import { checkLimitValue } from '@/lib/platform/business/plan';
import { cleanLine } from '@/lib/text/normalize';

type Period = 'month' | 'year';
const CODE = /^[a-z][a-z_]{1,39}$/;
const MAX_NAME = 60;

type PriceRow = {
  id: string;
  region: Region;
  period: Period;
  amount: bigint;
  currency: string;
  validFrom: Date;
};
const priceOf = ({ amount, currency, ...row }: PriceRow) => {
  if (!isCurrency(currency)) throw new AppError('plan.unknown_currency');
  return { ...row, price: money(amount, currency) };
};
export type PriceLine = ReturnType<typeof priceOf>;

/** Of each region and period the one that counts now, and those that begin later. */
export function countingNow(prices: readonly PriceLine[], now: Date): Map<string, PriceLine> {
  const found = new Map<string, PriceLine>();
  for (const price of prices) {
    const key = `${price.region}.${price.period}`;
    const best = found.get(key);
    if (price.validFrom <= now && (!best || isLater(price, best))) found.set(key, price);
  }
  return found;
}
const isLater = (a: PriceLine, b: PriceLine) =>
  a.validFrom > b.validFrom || (a.validFrom.getTime() === b.validFrom.getTime() && a.id > b.id);

const PRICES = {
  orderBy: [{ validFrom: 'desc' as const }, { id: 'desc' as const }],
  select: {
    id: true,
    region: true,
    period: true,
    amount: true,
    currency: true,
    validFrom: true,
  },
};

export async function listPlans(scope: PlatformScope) {
  const me = await authorizePlatform(scope, 'plan.view');
  const plans = await scope.tx.plan.findMany({
    orderBy: [{ position: 'asc' }, { code: 'asc' }],
    include: {
      limits: true,
      modules: true,
      prices: PRICES,
      _count: { select: { subscriptions: { where: { status: { not: 'ended' } } } } },
    },
  });
  const now = new Date();
  return {
    canEdit: mayPlatform(me.role, 'plan.edit'),
    plans: plans.map(({ prices, limits, modules, _count, ...plan }) => ({
      ...plan,
      prices: [...countingNow(prices.map(priceOf), now).values()],
      limits: valuesOf(limits),
      modules: modules.length,
      customers: _count.subscriptions,
    })),
  };
}
export type PlanRow = Awaited<ReturnType<typeof listPlans>>['plans'][number];

const valuesOf = (limits: readonly { name: string; value: number | null }[]) =>
  LIMITS.map((name) => {
    const row = limits.find((limit) => limit.name === name);
    // A limit that nobody has set allows nothing, as in limitOf().
    return { name, value: row ? row.value : 0 };
  });

export async function readPlan(scope: PlatformScope, id: string) {
  const me = await authorizePlatform(scope, 'plan.view');
  const plan = isId(id)
    ? await scope.tx.plan.findUnique({
        where: { id },
        include: {
          limits: true,
          modules: true,
          prices: PRICES,
          _count: { select: { subscriptions: { where: { status: { not: 'ended' } } } } },
        },
      })
    : null;
  if (!plan) throw new AppError('not_found');
  const { prices, limits, modules, _count, ...rest } = plan;
  const lines = prices.map(priceOf);
  const now = new Date();
  const counting = new Set([...countingNow(lines, now).values()].map((line) => line.id));
  return {
    ...rest,
    canEdit: mayPlatform(me.role, 'plan.edit'),
    customers: _count.subscriptions,
    limits: valuesOf(limits),
    modules: modules.map(({ module }) => module),
    prices: lines.map((line) => ({
      ...line,
      state: counting.has(line.id)
        ? ('now' as const)
        : line.validFrom > now
          ? ('later' as const)
          : ('past' as const),
    })),
    history: (await historyOf(scope, 'Plan', id)).lines,
  };
}
export type PlanPage = Awaited<ReturnType<typeof readPlan>>;

export type PlanContent = {
  nameFa: string;
  nameEn: string;
  position: number;
  /** null: without a limit. */
  limits: Record<LimitName, number | null>;
  modules: readonly string[];
};

function checkContent(input: PlanContent) {
  const nameFa = cleanLine(input.nameFa);
  const nameEn = cleanLine(input.nameEn);
  if (!nameFa || nameFa.length > MAX_NAME) throw new AppError('plan.name_fa');
  if (!nameEn || nameEn.length > MAX_NAME) throw new AppError('plan.name_en');
  const { position } = input;
  if (!Number.isSafeInteger(position) || position < 0 || position > 1000) {
    throw new AppError('plan.position');
  }
  for (const name of LIMITS) checkLimitValue(input.limits[name]);
  const modules = [...new Set(input.modules)].toSorted();
  if (!modules.every(isModule)) throw new AppError('not_found');
  return { nameFa, nameEn, position, limits: input.limits, modules };
}

/** Limits and modules of a plan, as they shall be. What is right already is not touched. */
async function writeContent(
  { tx }: PlatformScope,
  planId: string,
  { limits, modules }: Pick<ReturnType<typeof checkContent>, 'limits' | 'modules'>,
) {
  for (const name of LIMITS) {
    await tx.planLimit.upsert({
      where: { planId_name: { planId, name } },
      create: { planId, name, value: limits[name] },
      update: { value: limits[name] },
    });
  }
  await tx.planModule.deleteMany({ where: { planId, module: { notIn: modules } } });
  await tx.planModule.createMany({
    data: modules.map((module) => ({ planId, module })),
    skipDuplicates: true,
  });
}

/** One change of plans at a time: two at once could otherwise save half of each. */
const lockPlans = ({ tx }: PlatformScope) =>
  tx.$queryRaw`select "id" from "Plan" order by "id" for no key update`;

/** A new plan is offered at once, and has no price until somebody adds one. */
export async function createPlan(
  scope: PlatformScope,
  { code: typed, ...input }: PlanContent & { code: string },
  proof?: PlatformProof,
): Promise<string> {
  await authorizePlatform(scope, 'plan.edit', proof);
  const code = cleanLine(typed).toLowerCase();
  if (!CODE.test(code)) throw new AppError('plan.code');
  const content = checkContent(input);
  await lockPlans(scope);
  if (await scope.tx.plan.findUnique({ where: { code } })) throw new AppError('plan.code_taken');
  const { nameFa, nameEn, position } = content;
  const { id } = await scope.tx.plan.create({
    data: { code, nameFa, nameEn, position },
    select: { id: true },
  });
  await writeContent(scope, id, content);
  await writePlatformAudit(scope, {
    action: 'plan.create',
    targetType: 'Plan',
    targetId: id,
    after: { code, ...content },
  });
  return id;
}

/** Names, limits and modules. It counts at once for everybody who has the plan. */
export async function savePlan(
  scope: PlatformScope,
  { id, ...input }: PlanContent & { id: string },
  proof?: PlatformProof,
): Promise<void> {
  await authorizePlatform(scope, 'plan.edit', proof);
  const content = checkContent(input);
  await lockPlans(scope);
  const { tx } = scope;
  const before = isId(id)
    ? await tx.plan.findUnique({ where: { id }, include: { limits: true, modules: true } })
    : null;
  if (!before) throw new AppError('not_found');
  const { nameFa, nameEn, position } = content;
  await tx.plan.update({ where: { id }, data: { nameFa, nameEn, position }, select: { id: true } });
  await writeContent(scope, id, content);
  await writePlatformAudit(scope, {
    action: 'plan.save',
    targetType: 'Plan',
    targetId: id,
    before: {
      nameFa: before.nameFa,
      nameEn: before.nameEn,
      position: before.position,
      limits: Object.fromEntries(before.limits.map(({ name, value }) => [name, value])),
      modules: before.modules.map(({ module }) => module).toSorted(),
    },
    after: content,
  });
}

/** A retired plan is not offered any more. Who has it keeps it. */
export async function retirePlan(
  scope: PlatformScope,
  { id, isRetired }: { id: string; isRetired: boolean },
  proof?: PlatformProof,
): Promise<void> {
  await authorizePlatform(scope, 'plan.edit', proof);
  await lockPlans(scope);
  const plan = isId(id) ? await scope.tx.plan.findUnique({ where: { id } }) : null;
  if (!plan) throw new AppError('not_found');
  // New businesses begin with it, and everybody whose subscription ends comes to it.
  if (isRetired && plan.isDefault) throw new AppError('plan.default_stays');
  if (Boolean(plan.retiredAt) === isRetired) throw new AppError('business.already');
  await scope.tx.plan.update({
    where: { id },
    data: { retiredAt: isRetired ? new Date() : null },
    select: { id: true },
  });
  await writePlatformAudit(scope, {
    action: isRetired ? 'plan.retire' : 'plan.offer',
    targetType: 'Plan',
    targetId: id,
    after: { isRetired },
  });
}

export type NewPrice = {
  planId: string;
  region: Region;
  period: Period;
  price: Money;
  /** null: from now on. */
  from: Date | null;
};

/** The rial is for Iran alone, and Iran pays in nothing else. */
export const fitsRegion = (region: Region, currency: CurrencyCode): boolean =>
  (region === 'iran') === (currency === 'IRR');

/** A price never changes: a new one is added. Who has agreed on an older one keeps that. */
export async function addPrice(
  scope: PlatformScope,
  { planId, region, period, price, from }: NewPrice,
  proof?: PlatformProof,
): Promise<void> {
  await authorizePlatform(scope, 'plan.edit', proof);
  const { amount, currency } = price;
  if (amount < 0n || !fitsRegion(region, currency)) throw new AppError('plan.price_currency');
  await lockPlans(scope);
  const { tx } = scope;
  // By the clock of the database, which also says which price counts now.
  const [clock] = await tx.$queryRaw<{ now: Date }[]>`
    select date_trunc('milliseconds', clock_timestamp()) as "now"`;
  const { now } = clock!;
  // What was valid yesterday is history. Nobody changes it afterwards.
  if (from && from <= now) throw new AppError('plan.price_past');
  const plan = isId(planId) ? await tx.plan.findUnique({ where: { id: planId } }) : null;
  if (!plan) throw new AppError('not_found');
  const validFrom = from ?? now;
  const same = await tx.planPrice.findFirst({ where: { planId, region, period, validFrom } });
  if (same) throw new AppError('plan.price_taken');
  const { id } = await tx.planPrice.create({
    data: { planId, region, period, amount, currency, validFrom },
    select: { id: true },
  });
  await writePlatformAudit(scope, {
    action: 'plan.price',
    targetType: 'Plan',
    targetId: planId,
    after: { priceId: id, region, period, amount, currency, validFrom },
  });
}
