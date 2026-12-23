import { writeAudit } from '@/lib/audit';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import type { Locale } from '@/lib/i18n/locale';
import type { Day } from '@/lib/time';
import { daySchema, nameSchema, toDate, toDay } from './values';

/** `public`: an official holiday of the country. `own`: only this business is closed. */
export type Holiday = { day: Day; name: string; source: 'public' | 'own' };

/** Which official holidays a business has. A business outside Iran enters its own closed days. */
const COUNTRY_OF = { iran: 'IR', international: null } as const;

/**
 * All holidays of a business from `from` to `to`, both included, in order. The date picker shows
 * them, and working hours, reminders and deadlines ask here which days are closed. The weekly day off
 * is not in this list: it belongs to the working hours.
 */
export async function listHolidays(
  { tx, businessId }: TenantScope,
  range: { from: Day; to: Day },
  locale: Locale,
): Promise<Holiday[]> {
  const day = { gte: toDate(daySchema.parse(range.from)), lte: toDate(daySchema.parse(range.to)) };
  const business = await tx.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { region: true },
  });
  const country = COUNTRY_OF[business.region];
  const official = country ? await tx.publicHoliday.findMany({ where: { country, day } }) : [];
  const own = await tx.closedDay.findMany({ where: { businessId, day, deletedAt: null } });
  return [
    ...official.map((row) => ({
      day: toDay(row.day),
      name: locale === 'fa' ? row.nameFa : row.nameEn,
      source: 'public' as const,
    })),
    ...own.map((row) => ({ day: toDay(row.day), name: row.name, source: 'own' as const })),
  ].sort((a, b) => a.day.localeCompare(b.day));
}

/** Closes the business on this day. Doing it again only changes the name. */
export async function addClosedDay(scope: TenantScope, input: { day: Day; name: string }) {
  const { tx, businessId, actor } = scope;
  const day = daySchema.parse(input.day);
  const name = nameSchema.parse(input.name);
  const key = { businessId_day: { businessId, day: toDate(day) } };
  const old = await tx.closedDay.findUnique({ where: key });
  if (old && !old.deletedAt && old.name === name) return;
  const row = await tx.closedDay.upsert({
    where: key,
    create: {
      businessId,
      day: toDate(day),
      name,
      createdByType: actor.type,
      createdById: actor.id,
    },
    update: { name, deletedAt: null },
    select: { id: true },
  });
  await writeAudit(scope, {
    action: 'closed_day.add',
    targetType: 'ClosedDay',
    targetId: row.id,
    before: old && !old.deletedAt ? { day, name: old.name } : undefined,
    after: { day, name },
  });
}

/** Opens the business again on this day. */
export async function removeClosedDay(scope: TenantScope, input: Day) {
  const { tx, businessId } = scope;
  const day = daySchema.parse(input);
  const row = await tx.closedDay.findFirst({
    where: { businessId, day: toDate(day), deletedAt: null },
  });
  if (!row) throw new AppError('holidays.not_found');
  await tx.closedDay.update({
    where: { businessId_day: { businessId, day: toDate(day) } },
    data: { deletedAt: new Date() },
    select: { id: true },
  });
  await writeAudit(scope, {
    action: 'closed_day.remove',
    targetType: 'ClosedDay',
    targetId: row.id,
    before: { day, name: row.name },
  });
}
