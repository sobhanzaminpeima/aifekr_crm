import type { TenantScope } from '@/lib/db';
import { databaseNow } from '@/lib/db';
import type { Industry } from '@/lib/business/industries';
import { FEATURES, usesFeature, type Feature } from './goal';
import { healthNow, zoneOf } from '@/lib/pilot/journeys';
import { numbersOf } from '@/lib/pilot/week';
import { addDays, addMonths, dayIn, formatDay, partsOf, periodDays, startOfDay } from '@/lib/time';
import { fixedName } from './journeys';
import { queueTouch, stopReached } from './send';

// Once a day: which message of which journey fits this business now. It only fills the queue. What is
// told comes from the rows of the business, never from a guess.

const DAY = 86_400_000;
const HOLD: Record<string, number> = { use_falls: 60, bad_experience: 30, unused_feature: 30 };

export async function careDay(s: TenantScope, at?: Date): Promise<void> {
  const now = at ?? (await databaseNow(s.tx));
  const { zone, region, createdAt } = await zoneOf(s);
  const calendar = region === 'iran' ? ('jalali' as const) : ('gregorian' as const);
  const locale = region === 'iran' ? ('fa' as const) : ('en' as const);
  const day = dayIn(now, zone);
  const age = Math.floor((now.getTime() - createdAt.getTime()) / DAY);
  await stopReached(s, now);
  /** The same journey was not used lately, whatever became of it. */
  const isFree = async (journey: string) =>
    (await s.tx.careTouch.count({
      where: { journey, createdAt: { gt: new Date(now.getTime() - HOLD[journey]! * DAY) } },
    })) === 0;

  const { health, activated } = await healthNow(s, now);

  // Days 1 to 7: the next thing that is missing until the first real result.
  if (!activated && age >= 1 && age <= 7) {
    const step = health.channels === 0 ? 'channel' : 'answer';
    const kind = step === 'channel' ? 'first_steps_channel' : 'first_steps_answer';
    const key = `first_steps:${age >= 4 ? 2 : 1}`;
    await queueTouch(s, { journey: 'first_steps', key, kind }, now);
  }

  if (health.reasons.includes('use_falls') && (await isFree('use_falls')))
    await queueTouch(
      s,
      {
        journey: 'use_falls',
        key: `use_falls:${day}`,
        kind: 'use_falls',
        data: { days: String(health.activeDays) },
        why: { reason: 'use_falls', days: health.activeDays, staff: health.staffActive },
      },
      now,
    );

  const cause = health.reasons.includes('tickets_open')
    ? 'talk'
    : health.reasons.includes('wrong_answers')
      ? 'answers'
      : null;
  if (cause && (await isFree('bad_experience')))
    await queueTouch(
      s,
      {
        journey: 'bad_experience',
        key: `bad_experience:${day}`,
        kind: cause === 'talk' ? 'sorry_late' : 'sorry_answers',
        data: { cause },
        why: { reason: cause === 'talk' ? 'tickets_open' : 'wrong_answers' },
      },
      now,
    );

  await monthReport(s, now);
  if (activated && age >= 14 && (await isFree('unused_feature'))) await tip(s, now);

  // The birthday of the work together, in the calendar of the business.
  const [born, today] = [partsOf(dayIn(createdAt, zone), calendar), partsOf(day, calendar)];
  const years = today.year - born.year;
  if (years > 0 && today.month === born.month && today.day === born.day)
    await queueTouch(
      s,
      {
        journey: 'anniversary',
        key: `anniversary:${years}`,
        kind: 'anniversary',
        data: { years: String(years) },
      },
      now,
    );

  const sub = await s.tx.subscription.findUnique({
    where: { businessId: s.businessId },
    include: { price: { select: { period: true } } },
  });
  // Before a year ends: what it has brought. The invoice and its price come on their own.
  if (
    sub?.status === 'active' &&
    sub.price?.period === 'year' &&
    sub.endsAt &&
    sub.endsAt > now &&
    sub.endsAt.getTime() - now.getTime() <= 30 * DAY
  ) {
    const { numbers } = await numbersOf(s, new Date(now.getTime() - 365 * DAY), now);
    if (numbers.answered || numbers.deals)
      await queueTouch(
        s,
        {
          journey: 'year_results',
          key: `year_results:${dayIn(sub.endsAt, zone)}`,
          kind: 'year_results',
          data: {
            answered: String(numbers.answered),
            deals: String(numbers.deals),
            day: formatDay(dayIn(sub.endsAt, zone), locale, undefined, calendar),
          },
        },
        now,
      );
  }

  // Once after a paid plan has ended: the data stays, and can be taken along.
  const last = await s.tx.subscriptionEvent.findFirst({
    where: { before: { gt: 0 }, monthly: 0 },
    orderBy: { createdAt: 'desc' },
    select: { id: true, kind: true, reason: true, createdAt: true },
  });
  if (
    last &&
    sub?.status === 'ended' &&
    ['cancelled', 'unpaid', 'refund'].includes(last.kind) &&
    now.getTime() - last.createdAt.getTime() < 3 * DAY
  )
    await queueTouch(
      s,
      { journey: 'after_leaving', key: `after_leaving:${last.id}`, kind: 'after_leaving' },
      now,
    );

  // Months later, when the reason that they gave has been put right.
  if (last?.reason && last.kind === 'cancelled' && sub?.status === 'ended') {
    const [rule] = await s.tx.$queryRaw<{ day: number }[]>`
      select care_rule(${fixedName(last.reason)}, 0) as day`;
    const fixed = rule!.day * DAY;
    if (
      fixed > last.createdAt.getTime() - DAY &&
      now.getTime() - last.createdAt.getTime() < 180 * DAY
    )
      await queueTouch(
        s,
        {
          journey: 'reason_fixed',
          key: `reason_fixed:${last.id}`,
          kind: 'reason_fixed',
          why: { reason: last.reason },
        },
        now,
      );
  }
}

/** The month that is over, beside the one before it. Only for a whole month of work. */
async function monthReport(s: TenantScope, now: Date): Promise<void> {
  const { zone, region, createdAt } = await zoneOf(s);
  const calendar = region === 'iran' ? ('jalali' as const) : ('gregorian' as const);
  const thisMonth = periodDays(dayIn(now, zone), 'month', calendar).from;
  // Later than this it is no news any more.
  if (addDays(thisMonth, 10) < dayIn(now, zone)) return;
  const [before, past] = [-2, -1].map((n) => addMonths(thisMonth, n, calendar)) as [
    typeof thisMonth,
    typeof thisMonth,
  ];
  const start = startOfDay(past, zone);
  const key = `monthly:${past}`;
  if (createdAt > start || (await s.tx.careTouch.count({ where: { key } })) > 0) return;
  const { numbers } = await numbersOf(s, start, startOfDay(thisMonth, zone));
  const older = await numbersOf(s, startOfDay(before, zone), start);
  const { answered, unanswered, deals } = numbers;
  const kind =
    !answered && !deals ? 'monthly_weak' : unanswered > 0 ? 'monthly_unanswered' : 'monthly';
  await queueTouch(
    s,
    {
      journey: 'monthly',
      key,
      kind,
      data: {
        answered: String(answered),
        unanswered: String(unanswered),
        deals: String(deals),
        before: String(older.numbers.answered),
      },
    },
    now,
  );
}

const SERVICE_FIRST: readonly Industry[] = [
  'clinic',
  'education',
  'legal',
  'contracting',
  'services_repairs',
  'advertising_consulting',
  'immigration_tourism',
  'insurance',
];
/** One feature that would help with what this business really does, and that it does not use. */
async function tip(s: TenantScope, now: Date): Promise<void> {
  const from = new Date(now.getTime() - 60 * DAY);
  const { numbers } = await numbersOf(s, from, now);
  const { industry } = await s.tx.business.findUniqueOrThrow({
    where: { id: s.businessId },
    select: { industry: true },
  });
  const fits: Record<Feature, boolean> = {
    knowledge: numbers.answered >= 10,
    automation: numbers.deals >= 10,
    target: numbers.deals >= 10,
  };
  // Who sells hours is asked the same things again and again. Who sells goods has steps that repeat.
  const isService = (SERVICE_FIRST as readonly string[]).includes(industry ?? '');
  const order: readonly Feature[] = isService ? ['knowledge', 'automation', 'target'] : FEATURES;
  for (const feature of order) {
    if (!fits[feature] || (await usesFeature(s, feature))) continue;
    const older = await s.tx.careTouch.findMany({
      where: { journey: 'unused_feature', key: { startsWith: `tip:${feature}:` } },
      select: { reason: true },
    });
    // Said no twice: never again.
    if (older.filter(({ reason }) => reason === 'dismissed').length >= 2 || older.length >= 4)
      continue;
    await queueTouch(
      s,
      {
        journey: 'unused_feature',
        key: `tip:${feature}:${older.length + 1}`,
        kind: `tip_${feature}`,
        data: { feature },
        why: { reason: 'unused_feature', feature },
      },
      now,
    );
    return;
  }
}
