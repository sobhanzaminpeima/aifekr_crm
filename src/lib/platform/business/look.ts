import { MODULES, type ModuleName } from '@/lib/business/modules';
import type { BusinessStatus, OwnerRow, PlatformScope, Region } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { isCurrency } from '@/lib/money/currency';
import { money } from '@/lib/money/money';
import { parsePhone } from '@/lib/phone';
import { LIMITS } from '@/lib/plans/limits';
import { mayPlatform, type PlatformAction } from '@/lib/platform/actions';
import { authorizePlatform } from '@/lib/platform/authorize';
import { cleanLine } from '@/lib/text/normalize';
import { isId } from './open';
import { SUBSCRIPTION_STATUSES } from './plan';
import { closingState } from './status';

export const PAGE = 50;
const HISTORY = 20;
const NOTES = 100;
const STATUSES: readonly string[] = ['active', 'suspended', 'closed'];

const REGIONS: readonly string[] = ['iran', 'international'];

export type BusinessFilter = {
  search?: string;
  status?: string;
  planId?: string;
  region?: string;
  subscription?: string;
  before?: string;
};

/** A number in any writing becomes the exact one; everything else is a part of a name, or an id. */
function searchFor(typed: string): string {
  const phone = parsePhone(typed);
  return phone.ok ? phone.e164 : cleanLine(typed).slice(0, 100);
}

/** One page of the customers, newest first. Something else than a known filter counts as none. */
export async function listBusinesses(scope: PlatformScope, filter: BusinessFilter) {
  await authorizePlatform(scope, 'business.view');
  const { search = '', status = '', planId = '', region = '', subscription = '' } = filter;
  const { before = '' } = filter;
  const rows = await scope.businesses({
    search: searchFor(search),
    status: STATUSES.includes(status) ? (status as BusinessStatus) : undefined,
    planId: isId(planId) ? planId : undefined,
    region: REGIONS.includes(region) ? (region as Region) : undefined,
    subscription: SUBSCRIPTION_STATUSES.find((one) => one === subscription),
    before: isId(before) ? before : undefined,
    limit: PAGE + 1,
  });
  return { rows: rows.slice(0, PAGE), hasMore: rows.length > PAGE, plans: await planNames(scope) };
}
export type BusinessList = Awaited<ReturnType<typeof listBusinesses>>;

export const planNames = ({ tx }: PlatformScope) =>
  tx.plan.findMany({
    orderBy: { position: 'asc' },
    select: { id: true, nameFa: true, nameEn: true, retiredAt: true },
  });

/** The id that follows this one, so that "before it" begins with the row itself. */
const after = (id: string) => {
  const digits = (BigInt(`0x${id.replaceAll('-', '')}`) + 1n).toString(16).padStart(32, '0');
  return digits.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
};

/** Account and usage of one. By its place in the list: a search would also look into the names. */
export async function rowOf(scope: PlatformScope, id: string) {
  if (!isId(id)) throw new AppError('not_found');
  const [row] = await scope.businesses({ before: after(id.toLowerCase()), limit: 1 });
  if (row?.id !== id.toLowerCase()) throw new AppError('not_found');
  return row;
}

/** What this person may do here. Only for the page; every service asks again. */
const rightsOf = (role: string) => {
  const may = (action: PlatformAction) => mayPlatform(role, action);
  return {
    suspend: may('business.suspend'),
    close: may('business.close'),
    plan: may('business.plan'),
    limits: may('business.limits'),
    modules: may('business.modules'),
    note: may('business.note'),
    flags: may('flag.edit'),
    seeFlags: may('flag.view'),
  };
};

/** Our people who had to do with it, by id. */
export async function staffNames({ tx }: PlatformScope, ids: readonly string[]) {
  const known = [...new Set(ids)].filter(isId);
  const rows = await tx.platformStaff.findMany({
    where: { id: { in: known } },
    select: { id: true, name: true },
  });
  return new Map(rows.map(({ id, name }) => [id, name]));
}

/** Everything on the page of one business. Nothing of what the business itself wrote is in it. */
export async function readBusiness(scope: PlatformScope, id: string, historyBefore?: string) {
  const me = await authorizePlatform(scope, 'business.view');
  const { tx } = scope;
  const row = await rowOf(scope, id);
  const rights = rightsOf(me.role);
  const subscription = await tx.subscription.findUnique({
    where: { businessId: row.id },
    include: { price: true },
  });
  const plans = await tx.plan.findMany({
    orderBy: { position: 'asc' },
    include: { limits: true, modules: true },
  });
  const isOver =
    !subscription ||
    subscription.status === 'ended' ||
    (subscription.status === 'trial' &&
      (!subscription.endsAt || subscription.endsAt <= new Date()));
  // As currentPlan() says it to the business itself.
  const counting = plans.find((plan) =>
    isOver ? plan.isDefault : plan.id === subscription.planId,
  );
  const ownLimits = await tx.subscriptionLimit.findMany({ where: { businessId: row.id } });
  const switches = await tx.moduleSwitch.findMany({ where: { businessId: row.id } });
  const { price } = subscription ?? {};
  const month = new Date(Date.now() - 30 * 86_400_000);
  const [credits] = await scope.tx.$queryRaw<[{ used: number }]>`
    select coalesce(-sum(units), 0)::int as used from "WalletEntry"
    where "businessId" = ${row.id}::uuid and kind in ('charge', 'reversal', 'dispute')
      and "createdAt" > ${month}`;
  const { used } = credits;
  return {
    row,
    rights,
    owners: ownersFor(me.role, await scope.owners(row.id)),
    subscription: subscription && {
      planId: subscription.planId,
      status: subscription.status,
      startedAt: subscription.startedAt,
      endsAt: subscription.endsAt,
      agreed:
        price && isCurrency(price.currency)
          ? { period: price.period, price: money(price.amount, price.currency) }
          : null,
    },
    counting: counting ?? null,
    plans: plans.map(({ id: planId, nameFa, nameEn, retiredAt }) => ({
      id: planId,
      nameFa,
      nameEn,
      retiredAt,
    })),
    limits: LIMITS.map((name) => {
      const own = ownLimits.find((limit) => limit.name === name);
      const ofPlan = counting?.limits.find((limit) => limit.name === name);
      return {
        name,
        /** What the platform knows without looking into the business. */
        used: name === 'users' ? row.members : name === 'credits' ? used : null,
        // A limit that nobody has set allows nothing, as in limitOf().
        ofPlan: ofPlan ? ofPlan.value : 0,
        own: own ? { value: own.value } : null,
      };
    }),
    modules: Object.entries(MODULES).map(([name, { startsOn }]) => {
      const inPlan = Boolean(counting?.modules.some(({ module }) => module === name));
      const chosen = switches.find(({ module }) => module === name)?.isOn;
      return { name: name as ModuleName, inPlan, isOn: inPlan && (chosen ?? startsOn) };
    }),
    flags: rights.seeFlags ? await flagsOf(scope, row.id) : [],
    notes: rights.note ? await notesOf(scope, row.id) : [],
    closing: rights.close && row.status !== 'closed' ? await closingState(scope, row.id) : null,
    history: await historyOf(scope, 'Business', row.id, historyBefore),
  };
}
export type BusinessPage = Awaited<ReturnType<typeof readBusiness>>;

/** Who only looks after the machines needs to call nobody, so the number does not go to them. */
const ownersFor = (role: string, owners: OwnerRow[]) =>
  owners.map(({ phone, ...owner }) => ({
    ...owner,
    phone: mayPlatform(role, 'business.note') ? phone : null,
  }));

async function flagsOf({ tx }: PlatformScope, businessId: string) {
  const flags = await tx.featureFlag.findMany({ orderBy: { name: 'asc' } });
  const choices = await tx.featureFlagChoice.findMany({ where: { businessId } });
  return flags.map(({ name, percent }) => ({
    name,
    percent,
    choice: choices.find(({ flag }) => flag === name)?.isOn ?? null,
  }));
}

async function notesOf(scope: PlatformScope, businessId: string) {
  const notes = await scope.tx.businessNote.findMany({
    where: { businessId, deletedAt: null },
    orderBy: { createdAt: 'desc' },
    take: NOTES,
    select: { id: true, text: true, createdAt: true, createdBy: { select: { name: true } } },
  });
  return notes.map(({ createdBy, ...note }) => ({ ...note, by: createdBy.name }));
}

/** What we did to one thing, newest first, from our own log. */
export async function historyOf(
  scope: PlatformScope,
  targetType: string,
  targetId: string,
  before?: string,
) {
  const isKnown =
    before && isId(before)
      ? await scope.tx.platformAuditLog.findFirst({
          where: { id: before, targetType, targetId },
          select: { id: true },
        })
      : null;
  const lines = await scope.tx.platformAuditLog.findMany({
    where: { targetType, targetId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: HISTORY + 1,
    ...(isKnown && { cursor: { id: isKnown.id }, skip: 1 }),
  });
  const names = await staffNames(
    scope,
    lines.map(({ actorId }) => actorId),
  );
  const shown = lines.slice(0, HISTORY).map((line) => {
    const values = (line.after ?? {}) as Record<string, unknown>;
    return {
      id: line.id,
      action: line.action,
      at: line.createdAt,
      by: names.get(line.actorId) ?? null,
      reason: typeof values.reason === 'string' ? values.reason : null,
    };
  });
  return { lines: shown, next: lines.length > HISTORY ? shown.at(-1)!.id : null };
}
export type History = Awaited<ReturnType<typeof historyOf>>;
