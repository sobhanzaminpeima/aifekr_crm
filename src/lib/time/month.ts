import {
  addDays,
  dayFrom,
  FIRST_DAY,
  LAST_DAY,
  monthLength,
  partsOf,
  periodDays,
  weekdayOf,
  type Calendar,
  type Day,
} from './day';

/** The day that a week begins with: Saturday is 0 and Friday is 6. */
export type WeekStart = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** The day inside the limits that is nearest to `day`. */
export const clampDay = (day: Day, min: Day = FIRST_DAY, max: Day = LAST_DAY): Day =>
  day < min ? min : day > max ? max : day;

export function weekOf(day: Day, weekStart: WeekStart = 0): { from: Day; to: Day } {
  const from = addDays(day, -((weekdayOf(day) - weekStart + 7) % 7));
  return { from, to: addDays(from, 6) };
}

/** The weeks of the month around `day`, seven places each. Empty places belong to another month. */
export function monthGrid(
  day: Day,
  calendar: Calendar,
  weekStart: WeekStart = 0,
): (Day | null)[][] {
  const { from: first, next } = periodDays(day, 'month', calendar);
  const weeks: (Day | null)[][] = [];
  for (let start = weekOf(first, weekStart).from; start < next; start = addDays(start, 7)) {
    weeks.push(
      Array.from({ length: 7 }, (_, index) => {
        const each = addDays(start, index);
        const shown = each >= first && each < next && each >= FIRST_DAY && each <= LAST_DAY;
        return shown ? each : null;
      }),
    );
  }
  return weeks;
}

/** The same date in another month. 31 becomes the last day of a shorter month. */
export function moveToMonth(day: Day, year: number, month: number, calendar: Calendar): Day {
  const date = Math.min(partsOf(day, calendar).day, monthLength(year, month, calendar));
  const found = dayFrom({ year, month, day: date }, calendar);
  // Only the first and the last supported month of the Gregorian calendar have missing days.
  return found ?? (year <= yearsOf(calendar).min ? FIRST_DAY : LAST_DAY);
}

export function addMonths(day: Day, count: number, calendar: Calendar): Day {
  const { year, month } = partsOf(day, calendar);
  const index = year * 12 + (month - 1) + count;
  const target = { year: Math.floor(index / 12), month: (index % 12) + 1 };
  const { min, max } = yearsOf(calendar);
  if (target.year < min) return FIRST_DAY;
  if (target.year > max) return LAST_DAY;
  return moveToMonth(day, target.year, target.month, calendar);
}

/** The years that exist in this calendar here. */
export const yearsOf = (calendar: Calendar, from: Day = FIRST_DAY, to: Day = LAST_DAY) => ({
  min: partsOf(from, calendar).year,
  max: partsOf(to, calendar).year,
});
