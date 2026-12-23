import { dayFrom, type Day } from '@/lib/time';
import { messagesOf } from '@/messages';

/** Month and day of the Jalali calendar. */
const DATES = [
  [1, 1, 'newYear'],
  [1, 2, 'nowruz'],
  [1, 3, 'nowruz'],
  [1, 4, 'nowruz'],
  [1, 12, 'republic'],
  [1, 13, 'nature'],
  [3, 14, 'khomeini'],
  [3, 15, 'khordad'],
  [11, 22, 'revolution'],
  [12, 29, 'oil'],
] as const;

export type NewHoliday = { day: Day; nameFa: string; nameEn: string };

/**
 * The official holidays of Iran that have the same solar date every year, compared with the official
 * calendar of 1405. The lunar ones move and depend on seeing the moon, so they are never calculated:
 * people enter them every year from the calendar of the Institute of Geophysics, University of Tehran.
 */
export const solarHolidays = (year: number): NewHoliday[] =>
  DATES.map(([month, day, key]) => {
    const found = dayFrom({ year, month, day }, 'jalali');
    if (!found) throw new RangeError(`Unsupported year: ${year}`);
    return {
      day: found,
      nameFa: messagesOf.fa.holidays[key],
      nameEn: messagesOf.en.holidays[key],
    };
  });
