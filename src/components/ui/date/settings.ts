import type { Holiday } from '@/lib/holidays';
import type { Locale } from '@/lib/i18n/locale';
import type { Calendar, DayLimits, WeekStart } from '@/lib/time';

export type DateSettings = DayLimits & {
  /** The zone of the business. It decides which day is today, never the clock zone of the browser. */
  zone: string;
  /** The calendar of the business. Without it, Jalali for Persian and Gregorian otherwise. */
  calendar?: Calendar;
  /** The first day of a week. Without it, Saturday for Persian and Monday otherwise. */
  weekStart?: WeekStart;
  /** Shown with their names; they can still be chosen. From listHolidays(). */
  holidays?: readonly Pick<Holiday, 'day' | 'name'>[];
};

export const weekStartOf = (locale: Locale): WeekStart => (locale === 'fa' ? 0 : 2);
