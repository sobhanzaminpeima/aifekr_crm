import { activity, daysBefore, openTalks } from '@/lib/care/goal';
import { queueTouch } from '@/lib/care/send';
import { databaseNow, type TenantScope } from '@/lib/db';
import { addDays, dayIn, startOfDay, weekOf } from '@/lib/time';
import { numbersOf, type WeekNumbers } from './week';

// The signals of the health of a business and its first journeys (docs/RETENTION.md). They hold only
// numbers, so the platform can read them without seeing anything of a customer.

const DAY = 86_400_000;
/** What one finished conversation takes a person, for the estimate of the saved time. */
const MINUTES_EACH = 4;
export const WEEKLY_SWITCH = 'pilot.weekly';
/** The strong ones: with two of them a business may leave soon. */
const STRONG = [
  'nobody_active',
  'no_channel',
  'no_answers',
  'approvals_waiting',
  'conversations_waiting',
  'payment_late',
  'use_falls',
] as const;
/** Worth a look, but no sign of leaving on their own. */
const SOFT = ['agents_little', 'wrong_answers', 'tickets_open'] as const;
export const HEALTH_REASONS = [...STRONG, ...SOFT] as const;
export type HealthReason = (typeof HEALTH_REASONS)[number];
export type Health = {
  colour: 'green' | 'yellow' | 'red';
  reasons: HealthReason[];
  activeDays: number;
  staffActive: number;
  channels: number;
  approvals: number;
  waiting: number;
  answered: number;
  deals: number;
  /** Conversations that the agents have finished. */
  automated?: number;
  /** Answers of the agents that a person has put right. */
  corrections?: number;
  /** Questions to us or to the reseller without an answer for two days. */
  talks?: number;
  isLate?: boolean;
  /** Changes by people in this week, and in a usual week of the three before it. */
  changes?: number;
  usual?: number;
};

/** Green without a reason, red with two strong ones or when nobody was there for a week. */
export function healthOf(numbers: Omit<Health, 'colour' | 'reasons'>): Health {
  const { automated, corrections = 0, talks = 0, isLate = false, changes = 0, usual = 0 } = numbers;
  const checks: Record<HealthReason, boolean> = {
    nobody_active: numbers.activeDays === 0,
    no_channel: numbers.channels === 0,
    no_answers: numbers.answered === 0,
    approvals_waiting: numbers.approvals > 5,
    conversations_waiting: numbers.waiting > 5,
    payment_late: isLate,
    // Few changes say nothing. From twenty a week on, half of them is a real fall.
    use_falls: usual >= 20 && changes * 2 < usual,
    // Under a tenth, and enough conversations to say so.
    agents_little:
      automated !== undefined && numbers.answered >= 10 && automated * 10 < numbers.answered,
    wrong_answers: corrections >= 3,
    tickets_open: talks > 0,
  };
  const reasons = HEALTH_REASONS.filter((name) => checks[name]);
  const strong = STRONG.filter((name) => checks[name]).length;
  const isRed = checks.nobody_active || strong > 1;
  return { colour: isRed ? 'red' : reasons.length ? 'yellow' : 'green', reasons, ...numbers };
}

export async function zoneOf({ tx, businessId }: TenantScope) {
  const { region, createdAt } = await tx.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { region: true, createdAt: true },
  });
  return { zone: region === 'iran' ? 'Asia/Tehran' : 'UTC', region, createdAt };
}

/** True only for the first call with this kind and day. */
async function signal(s: TenantScope, kind: string, day: string, data: object): Promise<boolean> {
  const { count } = await s.tx.businessSignal.createMany({
    data: [{ businessId: s.businessId, kind, day: new Date(day), data }],
    skipDuplicates: true,
  });
  return count === 1;
}

async function readHealth(s: TenantScope, week: WeekNumbers, now: Date): Promise<Health> {
  const active = await activity(s, daysBefore(now, 7), now);
  const older = await activity(s, daysBefore(now, 28), daysBefore(now, 7));
  const { createdAt } = await zoneOf(s);
  const sub = await s.tx.subscription.findUnique({
    where: { businessId: s.businessId },
    select: { status: true },
  });
  return healthOf({
    activeDays: active.days,
    staffActive: active.people,
    channels: week.channels,
    approvals: await s.tx.agentRequest.count({
      where: { state: 'pending', deletedAt: null, expiresAt: { gt: now } },
    }),
    waiting: week.unanswered,
    answered: week.answered,
    deals: week.deals,
    automated: week.resolutions,
    corrections: week.corrections,
    talks: await openTalks(s, daysBefore(now, 2)),
    isLate: sub?.status === 'past_due',
    changes: active.changes,
    // The first weeks are for setting up: more happens in them than later.
    usual: createdAt < daysBefore(now, 28) ? Math.round(older.changes / 3) : 0,
  });
}
/** The health at this moment, and whether the business has had its first real result. */
export async function healthNow(s: TenantScope, now: Date) {
  const { numbers, activated } = await numbersOf(s, daysBefore(now, 7), now);
  return { health: await readHealth(s, numbers, now), activated };
}

const isWeak = ({ answered, deals }: WeekNumbers) => !answered && !deals;
/** Numbers of the alerts are text, because the alert keeps no types. */
const texts = (n: WeekNumbers) => ({
  answered: String(n.answered),
  unanswered: String(n.unanswered),
  approved: String(n.approved),
  deals: String(n.deals),
  // The minutes are an estimate, and the text says how it is made.
  automated: String(n.resolutions),
  minutes: String(n.resolutions * MINUTES_EACH),
});

/** The daily part without files: health, welcome, first result and the report of the week. */
export async function journeys(s: TenantScope): Promise<void> {
  const now = await databaseNow(s.tx);
  const { zone, region, createdAt } = await zoneOf(s);
  const day = dayIn(now, zone);
  const { health, activated } = await healthNow(s, now);
  await signal(s, 'health', day, health);

  const seen = await s.tx.businessSignal.findMany({
    where: { kind: { in: ['welcome', 'first_result'] } },
    select: { kind: true },
  });
  const had = (kind: string) => seen.some((row) => row.kind === kind);
  const once = async (kind: 'welcome' | 'first_result') => {
    if (await signal(s, kind, day, {}))
      await queueTouch(s, { journey: kind, key: kind, kind }, now);
  };
  if (activated && !had('first_result')) await once('first_result');
  else if (!activated && !had('welcome') && now.getTime() - createdAt.getTime() < 7 * DAY)
    await once('welcome');

  // Once a week about the week before it, from its first to its last minute. A worker that was away
  // on the first morning tells it later, and the numbers are the same.
  const firstDay = weekOf(day, region === 'iran' ? 0 : 2).from;
  const start = startOfDay(addDays(firstDay, -7), zone);
  if (createdAt > start) return;
  const { numbers } = await numbersOf(s, start, startOfDay(firstDay, zone));
  if (!(await signal(s, 'weekly', firstDay, numbers))) return;
  const off = await s.tx.agentPolicy.findFirst({
    where: { name: WEEKLY_SWITCH, stopped: true, deletedAt: null },
    select: { id: true },
  });
  if (off) return;
  const kind = isWeak(numbers)
    ? 'weekly_weak'
    : numbers.resolutions > 0
      ? 'weekly_saved'
      : 'weekly';
  await queueTouch(
    s,
    { journey: 'weekly', key: `weekly:${firstDay}`, kind, data: texts(numbers) },
    now,
  );
}
