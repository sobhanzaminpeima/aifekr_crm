import { z } from 'zod';
import type { Prisma, TenantScope } from '@/lib/db';
import { addMonths, dayIn, instantOf, partsOf, wallClock, type Calendar } from '@/lib/time';

/** What the platform promises about money. The database reads the same setting with billing_rule(). */
export const RULES = 'billing.rules';
export const rulesSchema = z.strictObject({
  graceDays: z.int().min(1).max(60),
  trialDays: z.int().min(1).max(90),
  refundDays: z.int().min(0).max(60),
  noticeDays: z.int().min(3).max(30),
});
export type BillingRules = z.infer<typeof rulesSchema>;
export const USUAL_RULES: BillingRules = {
  graceDays: 7,
  trialDays: 14,
  refundDays: 7,
  noticeDays: 7,
};

type Reads = { tx: Pick<Prisma.TransactionClient, '$queryRaw'> };
export async function billingRules({ tx }: Reads): Promise<BillingRules> {
  const [row] = await tx.$queryRaw<[BillingRules]>`select
    billing_rule('graceDays', ${USUAL_RULES.graceDays}::int) as "graceDays",
    billing_rule('trialDays', ${USUAL_RULES.trialDays}::int) as "trialDays",
    billing_rule('refundDays', ${USUAL_RULES.refundDays}::int) as "refundDays",
    billing_rule('noticeDays', ${USUAL_RULES.noticeDays}::int) as "noticeDays"`;
  return row;
}

export type Place = { zone: string; calendar: Calendar };
export const placeOf = (region: 'iran' | 'international'): Place =>
  region === 'iran'
    ? { zone: 'Asia/Tehran', calendar: 'jalali' }
    : { zone: 'UTC', calendar: 'gregorian' };

export async function placeOfBusiness({ tx, businessId }: TenantScope) {
  const { region, name } = await tx.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { region: true, name: true },
  });
  return { ...placeOf(region), region, name };
}

/** One month or one year later, on the same day of the calendar and at the same hour. */
export function periodEnd(start: Date, period: 'month' | 'year', { zone, calendar }: Place): Date {
  const { day, time } = wallClock(start, zone);
  return instantOf(addMonths(day, period === 'month' ? 1 : 12, calendar), time.slice(0, 5), zone);
}

/** The month of the credits, such as 1405-10. */
export function creditMonth(now: Date, { zone, calendar }: Place): string {
  const { year, month } = partsOf(dayIn(now, zone), calendar);
  return `${year}-${String(month).padStart(2, '0')}`;
}

export type Offer = { amount: bigint; period: 'month' | 'year' };
export const perMonth = ({ amount, period }: Offer): bigint =>
  period === 'month' ? amount : amount / 12n;

/**
 * More each month, or from months to a year: at once. Anything smaller waits for the end of what is
 * paid, so nobody loses paid days.
 */
export const isAtOnce = (now: Offer | null, next: Offer): boolean =>
  !now || perMonth(next) > perMonth(now) || (now.period === 'month' && next.period === 'year');
