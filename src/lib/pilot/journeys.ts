import { raiseAlert } from '@/lib/alerts';
import { databaseNow, type TenantScope } from '@/lib/db';
import { addDays, dayIn, startOfDay, weekOf } from '@/lib/time';
import { ownersOf } from './owners';
import { numbersOf, type WeekNumbers } from './week';

// The signals of the health of a business and its first journeys (docs/RETENTION.md). They hold only
// numbers, so the platform can read them without seeing anything of a customer.

const DAY = 86_400_000;
export const WEEKLY_SWITCH = 'pilot.weekly';
export const HEALTH_REASONS = [
  'nobody_active',
  'no_channel',
  'no_answers',
  'approvals_waiting',
  'conversations_waiting',
] as const;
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
};

/** Green without a reason, yellow with one, red with more or when nobody was there for a week. */
export function healthOf(numbers: Omit<Health, 'colour' | 'reasons'>): Health {
  const checks: Record<HealthReason, boolean> = {
    nobody_active: numbers.activeDays === 0,
    no_channel: numbers.channels === 0,
    no_answers: numbers.answered === 0,
    approvals_waiting: numbers.approvals > 5,
    conversations_waiting: numbers.waiting > 5,
  };
  const reasons = HEALTH_REASONS.filter((name) => checks[name]);
  const isRed = checks.nobody_active || reasons.length > 1;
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
  const from = new Date(now.getTime() - 7 * DAY);
  const [active] = await s.tx.$queryRaw<{ days: number; people: number }[]>`
    select count(distinct ("createdAt" at time zone 'UTC')::date)::int as days,
      count(distinct "actorId")::int as people
    from "AuditLog" where "businessId" = ${s.businessId}::uuid and "actorType" = 'user'
      and "createdAt" >= ${from}`;
  return healthOf({
    activeDays: active!.days,
    staffActive: active!.people,
    channels: week.channels,
    approvals: await s.tx.agentRequest.count({
      where: { state: 'pending', deletedAt: null, expiresAt: { gt: now } },
    }),
    waiting: week.unanswered,
    answered: week.answered,
    deals: week.deals,
  });
}

const isWeak = ({ answered, deals }: WeekNumbers) => !answered && !deals;
/** Numbers of the alerts are text, because the alert keeps no types. */
const texts = (n: WeekNumbers) => ({
  answered: String(n.answered),
  unanswered: String(n.unanswered),
  approved: String(n.approved),
  deals: String(n.deals),
});

/** The daily part without files: health, welcome, first result and the report of the week. */
export async function journeys(s: TenantScope): Promise<void> {
  const now = await databaseNow(s.tx);
  const { zone, region, createdAt } = await zoneOf(s);
  const day = dayIn(now, zone);
  const from = new Date(now.getTime() - 7 * DAY);
  const { numbers, activated } = await numbersOf(s, from, now);
  await signal(s, 'health', day, await readHealth(s, numbers, now));

  const owners = await ownersOf(s);
  const seen = await s.tx.businessSignal.findMany({
    where: { kind: { in: ['welcome', 'first_result'] } },
    select: { kind: true },
  });
  const had = (kind: string) => seen.some((row) => row.kind === kind);
  if (activated && !had('first_result')) {
    if (await signal(s, 'first_result', day, {}))
      for (const owner of owners) await raiseAlert(s, owner, 'first_result', {});
  } else if (!activated && !had('welcome') && now.getTime() - createdAt.getTime() < 7 * DAY) {
    if (await signal(s, 'welcome', day, {}))
      for (const owner of owners) await raiseAlert(s, owner, 'welcome', {});
  }

  // Once a week about the week before it, from its first to its last minute. A worker that was away
  // on the first morning tells it later, and the numbers are the same.
  const firstDay = weekOf(day, region === 'iran' ? 0 : 2).from;
  const start = startOfDay(addDays(firstDay, -7), zone);
  if (createdAt > start) return;
  const past = await numbersOf(s, start, startOfDay(firstDay, zone));
  if (!(await signal(s, 'weekly', firstDay, past.numbers))) return;
  const off = await s.tx.agentPolicy.findFirst({
    where: { name: WEEKLY_SWITCH, stopped: true, deletedAt: null },
    select: { id: true },
  });
  if (off) return;
  const kind = isWeak(past.numbers) ? 'weekly_weak' : 'weekly';
  for (const owner of owners) await raiseAlert(s, owner, kind, texts(past.numbers));
}
