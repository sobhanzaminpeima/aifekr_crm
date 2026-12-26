import { z } from 'zod';
import { writePlatformAudit } from '@/lib/audit';
import {
  fixedName,
  infoOf,
  isJourney,
  JOURNEY_NAMES,
  TEXT_NUMBERS,
  type Journey,
} from '@/lib/care/journeys';
import { renewalOf, type Line, type Renewal } from '@/lib/care/renewal';
import { LEAVE_REASONS } from '@/lib/billing/plan';
import { databaseNow, type Platform, type PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { cleanText } from '@/lib/text/normalize';
import { addDays, addMonths, dayIn, periodDays, startOfDay, weekOf, type Day } from '@/lib/time';
import { mayPlatform } from './actions';
import { authorizePlatform } from './authorize';
import { isId } from './business/open';
import { healthSchema, type HealthData } from './operations/retention';
import type { PlatformProof } from './proof';

// Keeping customers, for the people of the platform. Everything here comes from numbers about a
// business: nothing that its customers wrote, and no name of one of them.

const ZONE = 'Asia/Tehran';
const CALENDAR = 'jalali';
const RULES = 'care.rules';
export const TODAY_SHOWN = 50;

// ---------------------------------------------------------------- the agent
export type Result = { sent: number; reached: number; held: number; heldReached: number };
export type Advice = {
  /** `message`: the text of the journey. `call`: a person should talk with them. */
  action: 'message' | 'call';
  why: 'big' | 'late_money' | 'message_fails' | 'usual';
};
const share = (part: number, all: number) => (all === 0 ? null : part / all);

/**
 * The retention agent of the platform. It gets numbers and gives back one proposal. It has nothing in
 * its hands that sends, gives credit or changes a plan. What it has learned is the result of the
 * messages that people have approved: a journey that helps no more than silence is no longer proposed.
 */
export function advise(input: {
  health: HealthData | null;
  monthly: bigint;
  /** From this monthly price on, a person calls. */
  bigFrom: bigint;
  result: Result;
}): Advice {
  const { health, monthly, bigFrom, result } = input;
  if (health?.reasons.includes('payment_late')) return { action: 'call', why: 'late_money' };
  if (monthly >= bigFrom && bigFrom > 0n) return { action: 'call', why: 'big' };
  const [told, silent] = [
    share(result.reached, result.sent),
    share(result.heldReached, result.held),
  ];
  if (result.sent >= 20 && told !== null && told <= (silent ?? 0))
    return { action: 'call', why: 'message_fails' };
  return { action: 'message', why: 'usual' };
}

// ---------------------------------------------------------------- results
const NOTHING: Result = { sent: 0, reached: 0, held: 0, heldReached: 0 };
async function resultsOf({
  tx,
}: PlatformScope): Promise<Record<Journey, Result & { off: number }>> {
  const rows = await tx.$queryRaw<
    {
      journey: string;
      sent: number;
      reached: number;
      held: number;
      heldReached: number;
      off: number;
    }[]
  >`
    select "journey",
      (count(*) filter (where "state" = 'sent'))::int as "sent",
      (count(*) filter (where "state" = 'sent' and "goalAt" is not null))::int as "reached",
      (count(*) filter (where "state" = 'held'))::int as "held",
      (count(*) filter (where "state" = 'held' and "goalAt" is not null))::int as "heldReached",
      (count(*) filter (where "state" = 'skipped' or "reason" = 'dismissed'))::int as "off"
    from "CareTouch" where "createdAt" > now() - interval '180 days' group by "journey"`;
  return Object.fromEntries(
    JOURNEY_NAMES.map((name) => {
      const row = rows.find(({ journey }) => journey === name);
      return [name, row ?? { ...NOTHING, off: 0 }];
    }),
  ) as Record<Journey, Result & { off: number }>;
}

// ---------------------------------------------------------------- numbers
export type Week = {
  from: Day;
  fresh: number;
  activated: number;
  active: number;
  risk: number;
  gone: number;
  back: number;
};
/** The last weeks, the newest first. The week that runs now is the first of them. */
export async function weeksOf({ tx }: PlatformScope, now: Date, count = 6): Promise<Week[]> {
  const today = weekOf(dayIn(now, ZONE)).from;
  const weeks: Week[] = [];
  for (let i = 0; i < count; i += 1) {
    const from = addDays(today, -7 * i);
    const [start, end] = [startOfDay(from, ZONE), startOfDay(addDays(from, 7), ZONE)];
    const [row] = await tx.$queryRaw<Omit<Week, 'from'>[]>`
      with health as (
        select distinct on ("businessId") "businessId", "data" from "BusinessSignal"
        where "kind" = 'health' and "createdAt" >= ${start} and "createdAt" < ${end}
        order by "businessId", "day" desc
      ), lines as (
        select "businessId", "before", "monthly", "createdAt" from "SubscriptionEvent"
        where "createdAt" < ${end}
      )
      select
        (select count(*) from "Business" where "createdAt" >= ${start} and "createdAt" < ${end})::int as "fresh",
        (select count(*) from "BusinessSignal" where "kind" = 'first_result'
          and "createdAt" >= ${start} and "createdAt" < ${end})::int as "activated",
        (select count(*) from health where ("data"->>'activeDays')::int > 0)::int as "active",
        (select count(*) from health where "data"->>'colour' = 'red')::int as "risk",
        (select count(distinct "businessId") from lines
          where "createdAt" >= ${start} and "before" > 0 and "monthly" = 0)::int as "gone",
        (select count(distinct l."businessId") from lines l
          where l."createdAt" >= ${start} and l."before" = 0 and l."monthly" > 0
            and exists (select from lines o where o."businessId" = l."businessId"
              and o."createdAt" < l."createdAt" and o."before" > 0 and o."monthly" = 0))::int as "back"`;
    weeks.push({ from, ...row! });
  }
  return weeks;
}

export const RENEWAL_GROUPS = ['plan', 'industry', 'reseller', 'cohort'] as const;
export type RenewalGroup = (typeof RENEWAL_GROUPS)[number];
/** The rate of renewal of one month, for everybody and for each part of one kind of group. */
export async function renewals(
  { tx }: PlatformScope,
  month: Day,
  by: RenewalGroup,
): Promise<{ all: Renewal; parts: { key: string; renewal: Renewal }[] }> {
  const { from, next } = periodDays(month, 'month', CALENDAR);
  const [start, end] = [startOfDay(from, ZONE), startOfDay(next, ZONE)];
  const rows = await tx.$queryRaw<
    (Line & { plan: string; industry: string | null; reseller: string | null; born: Date })[]
  >`
    select e."businessId"::text, e."createdAt" as "at", e."monthly", e."before",
      -- A price may be gone after the end. The currency follows from the region.
      coalesce(e."currency", case when b."region" = 'iran' then 'IRR' else 'USD' end) as "currency",
      p."code" as "plan", b."industry", r."name" as "reseller", b."createdAt" as "born"
    from "SubscriptionEvent" e join "Business" b on b."id" = e."businessId"
      join "Plan" p on p."id" = e."planId" left join "Reseller" r on r."id" = b."resellerId"
    where e."createdAt" < ${end}
    order by e."createdAt", e."id"`;
  // The group is the one of the first moment, so that a change of plan moves nobody out of it.
  const groups = new Map<string, string>();
  for (const row of rows) {
    if (row.at >= start && groups.has(row.businessId)) continue;
    const key = {
      plan: row.plan,
      industry: row.industry ?? '',
      reseller: row.reseller ?? '',
      cohort: periodDays(dayIn(row.born, ZONE), 'month', CALENDAR).from,
    }[by];
    groups.set(row.businessId, key);
  }
  const keys = [...new Set(groups.values())].sort();
  return {
    all: renewalOf(rows, start, end),
    parts: keys
      .map((key) => ({
        key,
        renewal: renewalOf(
          rows.filter(({ businessId }) => groups.get(businessId) === key),
          start,
          end,
        ),
      }))
      .filter(({ renewal }) => renewal.start > 0),
  };
}

// ---------------------------------------------------------------- the page
const kept = z.record(z.string(), z.string()).catch({});
const whySchema = z.record(z.string(), z.union([z.string(), z.number()])).catch({});

/** Who needs somebody today: messages that wait for a yes, the most important first. */
export async function todayOf(scope: PlatformScope) {
  const { tx } = scope;
  const results = await resultsOf(scope);
  const rows = await tx.$queryRaw<
    {
      id: string;
      businessId: string;
      name: string;
      reseller: string | null;
      region: 'iran' | 'international';
      journey: string;
      data: unknown;
      why: unknown;
      createdAt: Date;
      monthly: bigint;
      health: unknown;
      ownFa: string | null;
      ownEn: string | null;
    }[]
  >`
    select t."id"::text, t."businessId"::text, b."name", b."region"::text, r."name" as "reseller",
      t."journey", t."data", t."why", t."createdAt", j."textFa" as "ownFa", j."textEn" as "ownEn",
      coalesce((select e."monthly" from "SubscriptionEvent" e where e."businessId" = b."id"
        order by e."createdAt" desc, e."id" desc limit 1), 0)::bigint as "monthly",
      (select s."data" from "BusinessSignal" s where s."businessId" = b."id" and s."kind" = 'health'
        order by s."day" desc limit 1) as "health"
    from "CareTouch" t join "Business" b on b."id" = t."businessId"
      join "CareJourney" j on j."code" = t."journey"
      left join "Reseller" r on r."id" = b."resellerId"
    where t."state" = 'proposed' and t."expiresAt" > now() and b."status" = 'active'
    order by t."priority" desc, t."id" limit ${TODAY_SHOWN}`;
  const { bigFrom } = await careRules(scope);
  return rows.flatMap((row) => {
    if (!isJourney(row.journey)) return [];
    const health = healthSchema.safeParse(row.health).data ?? null;
    return [
      {
        ...row,
        journey: row.journey,
        data: kept.parse(row.data),
        /** The words of the owner of the platform instead of the usual text. */
        own: row.region === 'iran' ? row.ownFa : row.ownEn,
        why: whySchema.parse(row.why),
        health,
        advice: advise({ health, monthly: row.monthly, bigFrom, result: results[row.journey] }),
      },
    ];
  });
}

export async function readCare(scope: PlatformScope) {
  const me = await authorizePlatform(scope, 'retention.view');
  const now = await databaseNow(scope.tx);
  const thisMonth = periodDays(dayIn(now, ZONE), 'month', CALENDAR).from;
  const months = [];
  for (const back of [-1, -2, -3])
    months.push({
      month: addMonths(thisMonth, back, CALENDAR),
      ...(await renewals(scope, addMonths(thisMonth, back, CALENDAR), 'plan')).all,
    });
  const reasons = await scope.tx.subscriptionEvent.groupBy({
    by: ['kind', 'reason'],
    where: {
      before: { gt: 0 },
      monthly: 0,
      createdAt: { gt: new Date(now.getTime() - 90 * 86_400_000) },
    },
    _count: { _all: true },
  });
  return {
    today: await todayOf(scope),
    giftUnits: (await careRules(scope)).giftUnits,
    weeks: await weeksOf(scope, now),
    months,
    reasons: reasons
      .map(({ kind, reason, _count }) => ({ kind, reason, count: _count._all }))
      .sort((a, b) => b.count - a.count),
    canDecide: mayPlatform(me.role, 'care.decide'),
    canEdit: mayPlatform(me.role, 'care.edit'),
  };
}
export async function readRenewals(scope: PlatformScope, by: RenewalGroup, month?: Day) {
  await authorizePlatform(scope, 'retention.view');
  const now = await databaseNow(scope.tx);
  const thisMonth = periodDays(dayIn(now, ZONE), 'month', CALENDAR).from;
  const shown = month && month < thisMonth ? month : addMonths(thisMonth, -1, CALENDAR);
  return {
    month: periodDays(shown, 'month', CALENDAR).from,
    /** The last year, for the choice of the month. */
    months: Array.from({ length: 12 }, (_, i) => addMonths(thisMonth, -1 - i, CALENDAR)),
    ...(await renewals(scope, shown, by)),
  };
}

// ---------------------------------------------------------------- decisions
const textInput = z.string().max(2000).transform(cleanText).pipe(z.string().max(500));

/**
 * The yes, the no, or "I have called" of a person of ours. Only here a proposal becomes a message, and
 * only here credit goes along: within the limit of the owner, with a fresh proof.
 */
export async function decideTouch(
  scope: PlatformScope,
  id: string,
  decision: { kind: 'send'; text: string; units: number } | { kind: 'dismiss' | 'call' },
  proof?: PlatformProof,
): Promise<void> {
  const me = await authorizePlatform(scope, 'care.decide');
  const found = isId(id) && (await scope.tx.careTouch.findFirst({ where: { id } }));
  if (!found) throw new AppError('not_found');
  if (found.state !== 'proposed' || found.expiresAt <= (await databaseNow(scope.tx)))
    throw new AppError('care.over');
  const one = await scope.forBusiness(found.businessId);
  const sends = decision.kind === 'send';
  const text = sends ? textInput.safeParse(decision.text) : null;
  if (text && !text.success) throw new AppError('care.text');
  const units = sends ? decision.units : 0;
  if (units > 0) {
    await authorizePlatform(scope, 'care.gift', proof);
    // Only after a bad experience, and never as a way around the price list.
    if (found.journey !== 'bad_experience') throw new AppError('care.no_gift');
    const { giftUnits } = await careRules(scope);
    if (!Number.isInteger(units) || units > giftUnits) throw new AppError('care.too_much');
  }
  const { count } = await one.careTouch.updateMany({
    where: { id, state: 'proposed' },
    data: {
      state: sends ? 'waiting' : decision.kind === 'call' ? 'called' : 'dismissed',
      ...(text?.data && { text: text.data }),
      credit: units,
      decidedById: me.staffId,
      decidedAt: await databaseNow(scope.tx),
    },
  });
  if (count === 0) throw new AppError('care.over');
  if (units > 0) {
    await scope.tx.$queryRaw`select give_credit(${units}::int, ${id})::text as done`;
    await scope.alertOwners(found.businessId, 'gift_given', { units: String(units) });
  }
  await writePlatformAudit(scope, {
    action: units > 0 ? 'care.gift' : 'care.decide',
    targetType: 'CareTouch',
    targetId: id,
    after: { businessId: found.businessId, journey: found.journey, decision: decision.kind, units },
  });
}

// ---------------------------------------------------------------- journeys and rules
export async function readJourneys(scope: PlatformScope) {
  const me = await authorizePlatform(scope, 'retention.view');
  const rows = await scope.tx.careJourney.findMany();
  const results = await resultsOf(scope);
  return {
    rules: await careRules(scope),
    canEdit: mayPlatform(me.role, 'care.edit'),
    canDecide: mayPlatform(me.role, 'care.decide'),
    journeys: JOURNEY_NAMES.flatMap((code) => {
      const row = rows.find((one) => one.code === code);
      return row ? [{ ...row, code, result: results[code], info: infoOf(code) }] : [];
    }),
  };
}

const own = textInput.transform((text) => text || null);
const journeyInput = z.strictObject({
  isOn: z.boolean(),
  needsYes: z.boolean(),
  holdout: z.number().int().min(0).max(50),
  textFa: own,
  textEn: own,
});
export async function saveJourney(
  scope: PlatformScope,
  code: string,
  raw: z.input<typeof journeyInput>,
  proof?: PlatformProof,
): Promise<void> {
  const me = await authorizePlatform(scope, 'care.edit', proof);
  if (!isJourney(code)) throw new AppError('not_found');
  const read = journeyInput.safeParse(raw);
  if (!read.success)
    throw new AppError(
      read.error.issues.some(({ path }) => path[0] === 'holdout') ? 'care.holdout' : 'care.text',
    );
  const known = TEXT_NUMBERS[code] ?? [];
  // A name in braces that we do not know would reach the customer as it is.
  for (const text of [read.data.textFa, read.data.textEn])
    for (const [, name] of (text ?? '').matchAll(/\{([^}]*)\}/g))
      if (!known.includes(name!)) throw new AppError('care.number');
  const before = await scope.tx.careJourney.findUniqueOrThrow({ where: { code } });
  await scope.tx.careJourney.update({
    where: { code },
    data: { ...read.data, updatedById: me.staffId, updatedAt: await databaseNow(scope.tx) },
  });
  const pick = ({ isOn, needsYes, holdout, textFa, textEn }: typeof before) => ({
    isOn,
    needsYes,
    holdout,
    textFa,
    textEn,
  });
  await writePlatformAudit(scope, {
    action: 'care.edit',
    targetType: 'CareJourney',
    targetId: code,
    before: pick(before),
    after: read.data,
  });
}

const rulesSchema = z.strictObject({
  referralUnits: z.number().int().min(1).max(10_000),
  referralMonth: z.number().int().min(1).max(100),
  giftUnits: z.number().int().min(1).max(1000),
  /** In toman for a month. */
  bigFrom: z.number().int().min(0).max(1_000_000_000),
});
export type CareRules = Omit<z.infer<typeof rulesSchema>, 'bigFrom'> & { bigFrom: bigint };
const keptRules = (value: unknown) =>
  z
    .record(z.string(), z.number())
    .catch({})
    .parse(value ?? {});
const USUAL = { referralUnits: 200, referralMonth: 5, giftUnits: 100, bigFrom: 5_000_000 };
export async function careRules({ tx }: PlatformScope): Promise<CareRules> {
  const row = await tx.platformSetting.findUnique({ where: { name: RULES } });
  const value = { ...USUAL, ...(rulesSchema.partial().strip().safeParse(row?.value).data ?? {}) };
  return { ...value, bigFrom: BigInt(value.bigFrom) * 10n };
}
export async function saveCareRules(
  scope: PlatformScope,
  raw: z.input<typeof rulesSchema>,
  proof?: PlatformProof,
): Promise<void> {
  const me = await authorizePlatform(scope, 'care.edit', proof);
  const read = rulesSchema.safeParse(raw);
  if (!read.success) throw new AppError('care.rules');
  const row = await scope.tx.platformSetting.findUnique({ where: { name: RULES } });
  // The days on which a reason was put right stand in the same row.
  const value = { ...keptRules(row?.value), ...read.data };
  await scope.tx.platformSetting.upsert({
    where: { name: RULES },
    create: { name: RULES, value, updatedById: me.staffId },
    update: { value, updatedById: me.staffId },
  });
  await writePlatformAudit(scope, {
    action: 'care.edit',
    targetType: 'PlatformSetting',
    targetId: RULES,
    before: (row?.value as object | undefined) ?? USUAL,
    after: read.data,
  });
}

// ---------------------------------------------------------------- a reason is gone
/**
 * What made people leave has been put right. The daily work of each business that left for this reason
 * then proposes one message. It still needs a yes, and reaches only owners who agreed to such news.
 */
export async function markFixed(scope: PlatformScope, reason: string): Promise<void> {
  const me = await authorizePlatform(scope, 'care.decide');
  if (!(LEAVE_REASONS as readonly string[]).includes(reason)) throw new AppError('not_found');
  const row = await scope.tx.platformSetting.findUnique({ where: { name: RULES } });
  const day = Math.floor((await databaseNow(scope.tx)).getTime() / 86_400_000);
  const value = { ...keptRules(row?.value), [fixedName(reason)]: day };
  await scope.tx.platformSetting.upsert({
    where: { name: RULES },
    create: { name: RULES, value, updatedById: me.staffId },
    update: { value, updatedById: me.staffId },
  });
  await writePlatformAudit(scope, {
    action: 'care.decide',
    targetType: 'CareJourney',
    targetId: 'reason_fixed',
    after: { reason },
  });
}

/** For the worker: what the retention agent found today, kept so that it can be read later. */
export async function retentionDay(platform: Platform): Promise<void> {
  await platform.withPlatform({ type: 'system', id: 'worker' }, async (scope) => {
    const now = await databaseNow(scope.tx);
    const day = dayIn(now, ZONE);
    const where = { kind_day: { kind: 'retention', day: new Date(day) } };
    if (await scope.tx.platformBrief.findUnique({ where })) return;
    const today = await todayOf(scope);
    const [week] = await weeksOf(scope, now, 1);
    await scope.tx.platformBrief.createMany({
      data: [
        {
          kind: 'retention',
          day: new Date(day),
          data: {
            waiting: today.length,
            calls: today.filter(({ advice }) => advice.action === 'call').length,
            risk: week!.risk,
            gone: week!.gone,
          },
        },
      ],
      skipDuplicates: true,
    });
  });
}
