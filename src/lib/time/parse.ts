import { toLatinDigits } from '@/lib/text/digits';
import { searchText } from '@/lib/text/normalize';
import { dayFrom, FIRST_DAY, JALALI_YEARS, LAST_DAY, type Calendar, type Day } from './day';
import { monthName } from './format';

export type DayResult =
  { ok: true; day: Day } | { ok: false; reason: 'empty' | 'format' | 'year' | 'no_such_day' };

/** Month names in both languages, in the form for searching. */
const monthNames: Partial<Record<Calendar, Map<string, number>>> = {};
function monthByName(name: string, calendar: Calendar): number | undefined {
  let map = monthNames[calendar];
  if (!map) {
    map = new Map();
    for (let month = 1; month <= 12; month++) {
      const day = dayFrom({ year: calendar === 'jalali' ? 1400 : 2000, month, day: 1 }, calendar)!;
      for (const locale of ['fa', 'en'] as const) {
        map.set(searchText(monthName(day, locale, calendar)), month);
      }
    }
    monthNames[calendar] = map;
  }
  return map.get(name);
}

/**
 * Reads a typed date: ۱۴۰۵/۱۰/۲, 1405-10-02, 14051002, ۲ دی ۱۴۰۵, and for the Jalali calendar also
 * ۲/۱۰/۱۴۰۵. Day before month is refused for Gregorian numbers, because 2/10/2026 has two meanings.
 * A year needs four digits: we never guess the century.
 */
export function parseDay(input: string, calendar: Calendar): DayResult {
  const text = searchText(toLatinDigits(input));
  if (!text) return { ok: false, reason: 'empty' };

  const numbers =
    /^(\d{4})\s?([/.\-\s])\s?(\d{1,2})\s?\2\s?(\d{1,2})$/.exec(text) ??
    /^(\d{4})()(\d{2})(\d{2})$/.exec(text);
  const dayFirst = /^(\d{1,2})\s?([/.\-])\s?(\d{1,2})\s?\2\s?(\d{4})$/.exec(text);
  const named = /^(\d{1,2}) ?(\p{L}+(?: \p{L}+)?) ?,? ?(\d{4})$/u.exec(text);

  let found: [year: number, month: number | undefined, day: number];
  if (numbers) found = [Number(numbers[1]), Number(numbers[3]), Number(numbers[4])];
  else if (dayFirst && calendar === 'jalali') {
    found = [Number(dayFirst[4]), Number(dayFirst[3]), Number(dayFirst[1])];
  } else if (named) found = [Number(named[3]), monthByName(named[2]!, calendar), Number(named[1])];
  else return { ok: false, reason: 'format' };

  const [year, month, day] = found;
  if (month === undefined) return { ok: false, reason: 'format' };
  const { min, max } =
    calendar === 'jalali'
      ? JALALI_YEARS
      : { min: Number(FIRST_DAY.slice(0, 4)), max: Number(LAST_DAY.slice(0, 4)) };
  // The most common slip: a Gregorian year in a Jalali field, or the other way round.
  if (year < min || year > max) return { ok: false, reason: 'year' };
  const result = dayFrom({ year, month, day }, calendar);
  return result ? { ok: true, day: result } : { ok: false, reason: 'no_such_day' };
}
