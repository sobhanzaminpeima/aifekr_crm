import { calendarOf, dayIn, rangeInstants, readDay, type Day, type DayRange } from '@/lib/time';
import type { Locale } from '@/lib/i18n/locale';

/**
 * The two days of a <DateRangeField name="period"> in the address of a page. With one day missing the
 * other one completes it, and the field then shows what was used.
 */
export function readPeriod(
  texts: { from?: string; to?: string },
  locale: Locale,
  zone: string,
  now = new Date(),
): { range?: DayRange; from?: Date; until?: Date; isWrong: boolean } {
  const found: (Day | null)[] = [];
  for (const text of [texts.from, texts.to]) {
    const result = readDay(text ?? '', calendarOf(locale));
    if (!result.ok) return { isWrong: true };
    found.push(result.day);
  }
  const [first, last] = found;
  if (!first && !last) return { isWrong: false };
  const from = first ?? last!;
  const today = dayIn(now, zone);
  const to = last ?? (today > from ? today : from);
  const range = from <= to ? { from, to } : { from: to, to: from };
  return { range, ...rangeInstants(range, zone), isWrong: false };
}
