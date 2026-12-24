import { z } from 'zod';
import { writePlatformAudit } from '@/lib/audit';
import type { PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import type { Day } from '@/lib/time';
import { solarHolidays, type NewHoliday } from './solar';
import { daySchema, nameSchema, toDate, toDay } from './values';

// The official holidays, for the super admin and the seed. Businesses can only read them.

const countrySchema = z.enum(['IR']);
const holidaySchema = z.object({ day: daySchema, nameFa: nameSchema, nameEn: nameSchema });

/** Adds a holiday. Returns false when the same day already has this name. */
export async function addPublicHoliday(
  scope: PlatformScope,
  country: 'IR',
  input: NewHoliday,
): Promise<boolean> {
  const { day, ...names } = holidaySchema.parse(input);
  const data = { country: countrySchema.parse(country), day: toDate(day), ...names };
  const [row] = await scope.tx.publicHoliday.createManyAndReturn({
    data: [data],
    skipDuplicates: true,
    select: { id: true },
  });
  if (!row) return false;
  await writePlatformAudit(scope, {
    action: 'public_holiday.add',
    targetType: 'PublicHoliday',
    targetId: row.id,
    after: { country, day, ...names },
  });
  return true;
}

async function findHoliday(scope: PlatformScope, id: string) {
  const row = await scope.tx.publicHoliday.findUnique({ where: { id: z.uuid().parse(id) } });
  if (!row) throw new AppError('holidays.not_found');
  const { country, day, nameFa, nameEn } = row;
  return { country, day: toDay(day) as Day, nameFa, nameEn };
}

/** A lunar holiday often moves by one day when the moon has been seen. */
export async function changePublicHoliday(scope: PlatformScope, id: string, input: NewHoliday) {
  const before = await findHoliday(scope, id);
  const { day, ...names } = holidaySchema.parse(input);
  await scope.tx.publicHoliday.update({
    where: { id },
    data: { day: toDate(day), ...names },
    select: { id: true },
  });
  await writePlatformAudit(scope, {
    action: 'public_holiday.change',
    targetType: 'PublicHoliday',
    targetId: id,
    before,
    after: { country: before.country, day, ...names },
  });
}

export async function removePublicHoliday(scope: PlatformScope, id: string) {
  const before = await findHoliday(scope, id);
  await scope.tx.publicHoliday.delete({ where: { id }, select: { id: true } });
  await writePlatformAudit(scope, {
    action: 'public_holiday.remove',
    targetType: 'PublicHoliday',
    targetId: id,
    before,
  });
}

/** Adds the holidays with a fixed solar date. Safe to repeat. Returns how many were new. */
export async function addSolarHolidays(scope: PlatformScope, year: number): Promise<number> {
  let added = 0;
  for (const holiday of solarHolidays(year)) {
    if (await addPublicHoliday(scope, 'IR', holiday)) added += 1;
  }
  return added;
}
