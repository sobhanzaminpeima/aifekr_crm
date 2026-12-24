import { addDays, periodDays, type Calendar, type Day } from './day';
import { weekOf, type WeekStart } from './month';
import { startOfDay } from './zone';

/** Both days are included. */
export type DayRange = { from: Day; to: Day };

export const RANGES = [
  'today',
  'yesterday',
  'thisWeek',
  'thisMonth',
  'lastMonth',
  'thisYear',
] as const;
export type RangeName = (typeof RANGES)[number];

/** The whole period, also its days to come. Month and year are those of the calendar. */
export function namedRange(
  name: RangeName,
  today: Day,
  calendar: Calendar,
  weekStart: WeekStart = 0,
): DayRange {
  const period = (day: Day, kind: 'month' | 'year') => {
    const { from, next } = periodDays(day, kind, calendar);
    return { from, to: addDays(next, -1) };
  };
  switch (name) {
    case 'today':
      return { from: today, to: today };
    case 'yesterday':
      return { from: addDays(today, -1), to: addDays(today, -1) };
    case 'thisWeek':
      return weekOf(today, weekStart);
    case 'thisMonth':
      return period(today, 'month');
    case 'lastMonth':
      return period(addDays(period(today, 'month').from, -1), 'month');
    case 'thisYear':
      return period(today, 'year');
  }
}

/** For a query: `from <= time AND time < until`, as instants in UTC. The zone is of the business. */
export const rangeInstants = ({ from, to }: DayRange, zone: string) => ({
  from: startOfDay(from, zone),
  until: startOfDay(addDays(to, 1), zone),
});
