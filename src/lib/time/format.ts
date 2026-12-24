import type { Locale } from '@/lib/i18n/locale';
import { localDigits } from '@/lib/text/digits';
import { partsOf, type Calendar, type Day } from './day';
import { wallClock } from './zone';

/** short ۱۴۰۵/۱۰/۰۲ · medium ۲ دی ۱۴۰۵ · long چهارشنبه ۲ دی ۱۴۰۵ */
export type DayStyle = 'short' | 'medium' | 'long';

export const calendarOf = (locale: Locale): Calendar => (locale === 'fa' ? 'jalali' : 'gregorian');

const names = new Map<string, Intl.DateTimeFormat>();

/** Names come from Intl. The order is ours, because Intl writes «۱۴۰۵ دی ۲, چهارشنبه». */
function nameOf(day: Day, part: 'month' | 'weekday', locale: Locale, calendar: Calendar): string {
  const id = `${locale}-u-ca-${calendar === 'jalali' ? 'persian' : 'gregory'}`;
  let format = names.get(id + part);
  if (!format) {
    format = new Intl.DateTimeFormat(id, { timeZone: 'UTC', [part]: 'long' });
    names.set(id + part, format);
  }
  const found = format.formatToParts(new Date(Date.parse(day))).find(({ type }) => type === part);
  return found!.value;
}

export function monthName(day: Day, locale: Locale, calendar: Calendar): string {
  return nameOf(day, 'month', locale, calendar);
}

export function weekdayName(day: Day, locale: Locale): string {
  return nameOf(day, 'weekday', locale, 'gregorian');
}

export function formatDay(
  day: Day,
  locale: Locale,
  style: DayStyle = 'medium',
  calendar: Calendar = calendarOf(locale),
): string {
  const { year, month, day: date } = partsOf(day, calendar);
  const pad = (value: number) => String(value).padStart(2, '0');
  if (style === 'short') {
    return localDigits([year, pad(month), pad(date)].join(locale === 'fa' ? '/' : '-'), locale);
  }
  const text = `${localDigits(date, locale)} ${monthName(day, locale, calendar)} ${localDigits(year, locale)}`;
  return style === 'long' ? `${nameOf(day, 'weekday', locale, calendar)} ${text}` : text;
}

/** Hour and minute on the clock of the business: ۱۴:۰۵. */
export const formatTime = (instant: Date, locale: Locale, zone: string): string =>
  localDigits(wallClock(instant, zone).time.slice(0, 5), locale);
