import {
  isLeapJalaaliYear,
  isValidJalaaliDate,
  jalaaliMonthLength,
  toGregorian,
  toJalaali,
} from 'jalaali-js';

export type Calendar = 'jalali' | 'gregorian';

/** A day without time and zone, always Gregorian: "2026-12-23". Sorts and compares as text. */
export type Day = `${number}-${number}-${number}`;
export type DayParts = { year: number; month: number; day: number };

/**
 * Jalali years 1200 to 1500. In this range the calculation is equal to the calendar of Intl on
 * every day, which a test proves. Outside it the two differ in some years, so we refuse.
 */
export const JALALI_YEARS = { min: 1200, max: 1500 } as const;
export const FIRST_DAY: Day = '1821-03-21';
export const LAST_DAY: Day = '2122-03-20';

const MS_PER_DAY = 86_400_000;
const pad = (value: number, size = 2) => String(value).padStart(size, '0');
const make = ({ year, month, day }: DayParts) => `${pad(year, 4)}-${pad(month)}-${pad(day)}` as Day;

export const isJalaliLeapYear = (year: number): boolean => isLeapJalaaliYear(year);

export function monthLength(year: number, month: number, calendar: Calendar): number {
  return calendar === 'jalali'
    ? jalaaliMonthLength(year, month)
    : new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Null when there is no such day, or when it is outside the supported years. */
export function dayFrom(parts: DayParts, calendar: Calendar): Day | null {
  const { year, month, day } = parts;
  if (![year, month, day].every(Number.isInteger) || month < 1 || month > 12 || day < 1)
    return null;
  if (calendar === 'jalali') {
    if (year < JALALI_YEARS.min || year > JALALI_YEARS.max) return null;
    if (!isValidJalaaliDate(year, month, day)) return null;
    const { gy, gm, gd } = toGregorian(year, month, day);
    return make({ year: gy, month: gm, day: gd });
  }
  if (year < 1000 || year > 9999 || day > monthLength(year, month, 'gregorian')) return null;
  const result = make(parts);
  return result >= FIRST_DAY && result <= LAST_DAY ? result : null;
}

export function partsOf(day: Day, calendar: Calendar): DayParts {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  if (calendar === 'gregorian') return { year, month, day: date };
  if (day < FIRST_DAY || day > LAST_DAY) throw new RangeError(`Unsupported day: ${day}`);
  const { jy, jm, jd } = toJalaali(year, month, date);
  return { year: jy, month: jm, day: jd };
}

/** For a value from outside, for example a JSON body. */
export function isDay(value: unknown): value is Day {
  const match = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number) as [number, number, number];
  return dayFrom({ year, month, day }, 'gregorian') !== null;
}

export const addDays = (day: Day, count: number): Day =>
  new Date(Date.parse(day) + count * MS_PER_DAY).toISOString().slice(0, 10) as Day;

/** Saturday is 0 and Friday is 6. */
export const weekdayOf = (day: Day): number => (new Date(Date.parse(day)).getUTCDay() + 1) % 7;

export type Period = 'day' | 'week' | 'month' | 'year';

/** The first day of the period that contains `day`, and the first day of the next one. */
export function periodDays(day: Day, period: Period, calendar: Calendar): { from: Day; next: Day } {
  if (period === 'day') return { from: day, next: addDays(day, 1) };
  if (period === 'week') {
    const from = addDays(day, -weekdayOf(day));
    return { from, next: addDays(from, 7) };
  }
  const { year, month, day: date } = partsOf(day, calendar);
  if (period === 'month') {
    const from = addDays(day, 1 - date);
    return { from, next: addDays(from, monthLength(year, month, calendar)) };
  }
  const months = Array.from({ length: 12 }, (_, index) => monthLength(year, index + 1, calendar));
  const sum = (lengths: number[]) => lengths.reduce((total, length) => total + length, 0);
  const from = addDays(day, 1 - date - sum(months.slice(0, month - 1)));
  return { from, next: addDays(from, sum(months)) };
}
