import { describe, expect, it } from 'vitest';
import { solarHolidays } from '@/lib/holidays/solar';
import {
  addDays,
  addMonths,
  clampDay,
  dayFrom,
  FIRST_DAY,
  isDay,
  LAST_DAY,
  monthGrid,
  moveToMonth,
  namedRange,
  partsOf,
  rangeInstants,
  RANGES,
  readDay,
  weekdayOf,
  weekOf,
  yearsOf,
  type Day,
} from '@/lib/time';

const jalali = (year: number, month: number, day: number) =>
  dayFrom({ year, month, day }, 'jalali')!;
const dates = (weeks: (Day | null)[][], calendar: 'jalali' | 'gregorian') =>
  weeks.map((week) => week.map((day) => (day ? partsOf(day, calendar).day : 0)).join(' '));

describe('the grid of a month', () => {
  it('starts a Jalali week on Saturday', () => {
    expect(dates(monthGrid('2026-12-23', 'jalali'), 'jalali')).toEqual([
      '0 0 0 1 2 3 4',
      '5 6 7 8 9 10 11',
      '12 13 14 15 16 17 18',
      '19 20 21 22 23 24 25',
      '26 27 28 29 30 0 0',
    ]);
  });

  it('can start on Monday, in the Gregorian calendar', () => {
    const weeks = monthGrid('2028-02-10', 'gregorian', 2);
    expect(dates(weeks, 'gregorian')).toEqual([
      '0 1 2 3 4 5 6',
      '7 8 9 10 11 12 13',
      '14 15 16 17 18 19 20',
      '21 22 23 24 25 26 27',
      '28 29 0 0 0 0 0',
    ]);
  });

  it('has 30 Esfand only in a leap year', () => {
    const last = (year: number) =>
      partsOf(
        monthGrid(jalali(year, 12, 1), 'jalali')
          .flat()
          .filter(Boolean)
          .at(-1)!,
        'jalali',
      ).day;
    expect([1403, 1404, 1405, 1408].map(last)).toEqual([30, 29, 29, 30]);
  });

  it('is complete for every month from 1200 to 1500', () => {
    let next = FIRST_DAY;
    for (let month = 0; month < 301 * 12; month++) {
      const weeks = monthGrid(next, 'jalali');
      for (const week of weeks) {
        week.forEach((day, place) => {
          if (day && weekdayOf(day) !== place) expect(day).toBe(`weekday ${place}`);
        });
      }
      const days = weeks.flat().filter((day) => day !== null);
      if (days[0] !== next) expect(days[0]).toBe(next);
      next = addDays(days.at(-1)!, 1);
    }
    expect(next).toBe(addDays(LAST_DAY, 1));
  });

  it('shows no day outside the supported years', () => {
    expect(monthGrid(LAST_DAY, 'gregorian').flat().filter(Boolean).at(-1)).toBe(LAST_DAY);
    expect(monthGrid(FIRST_DAY, 'gregorian').flat().filter(Boolean)[0]).toBe(FIRST_DAY);
  });
});

describe('moving', () => {
  it('goes to the last day of a shorter month', () => {
    expect(addMonths(jalali(1405, 6, 31), 1, 'jalali')).toBe(jalali(1405, 7, 30));
    expect(addMonths(jalali(1403, 12, 30), 12, 'jalali')).toBe(jalali(1404, 12, 29));
    expect(addMonths(jalali(1405, 1, 5), -1, 'jalali')).toBe(jalali(1404, 12, 5));
    expect(addMonths('2028-01-31', 1, 'gregorian')).toBe('2028-02-29');
    expect(moveToMonth(jalali(1405, 1, 31), 1405, 12, 'jalali')).toBe(jalali(1405, 12, 29));
  });

  it('stops at the edges of 1200 and 1500', () => {
    for (const calendar of ['jalali', 'gregorian'] as const) {
      expect(addMonths(FIRST_DAY, -1, calendar)).toBe(FIRST_DAY);
      expect(addMonths(LAST_DAY, 1, calendar)).toBe(LAST_DAY);
      expect(addMonths('1821-04-05', -1, calendar)).toBe(FIRST_DAY);
      expect(addMonths('2122-02-25', 1, calendar)).toBe(LAST_DAY);
    }
    expect(yearsOf('jalali')).toEqual({ min: 1200, max: 1500 });
    expect(yearsOf('gregorian')).toEqual({ min: 1821, max: 2122 });
    expect(clampDay('1700-01-01')).toBe(FIRST_DAY);
    expect(clampDay('2026-05-05', '2026-01-01', '2026-02-01')).toBe('2026-02-01');
  });

  it('finds the week for any first day', () => {
    expect(weekOf('2026-12-23')).toEqual({ from: '2026-12-19', to: '2026-12-25' });
    expect(weekOf('2026-12-23', 2)).toEqual({ from: '2026-12-21', to: '2026-12-27' });
    expect(weekOf('2026-12-19')).toEqual({ from: '2026-12-19', to: '2026-12-25' });
  });
});

describe('useful ranges', () => {
  it.each([
    ['today', '2026-12-23', '2026-12-23'],
    ['yesterday', '2026-12-22', '2026-12-22'],
    ['thisWeek', '2026-12-19', '2026-12-25'],
    ['thisMonth', '2026-12-22', '2027-01-20'],
    ['lastMonth', '2026-11-22', '2026-12-21'],
    ['thisYear', '2026-03-21', '2027-03-20'],
  ] as const)('%s, Jalali', (name, from, to) =>
    expect(namedRange(name, '2026-12-23', 'jalali')).toEqual({ from, to }),
  );

  it('uses the month and the year of the Gregorian calendar', () => {
    const range = (name: (typeof RANGES)[number]) => namedRange(name, '2028-03-31', 'gregorian', 2);
    expect(range('lastMonth')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
    expect(range('thisYear')).toEqual({ from: '2028-01-01', to: '2028-12-31' });
  });

  it('looks back over the new year, also over a leap year', () => {
    const newYear = jalali(1404, 1, 1);
    expect(namedRange('yesterday', newYear, 'jalali').from).toBe(jalali(1403, 12, 30));
    expect(namedRange('lastMonth', newYear, 'jalali').from).toBe(jalali(1403, 12, 1));
  });

  it('becomes instants in the zone of the business, with the last day included', () => {
    expect(rangeInstants({ from: '2026-12-23', to: '2026-12-23' }, 'Asia/Tehran')).toEqual({
      from: new Date('2026-12-22T20:30:00Z'),
      until: new Date('2026-12-23T20:30:00Z'),
    });
  });
});

describe('reading a field', () => {
  const limits = { min: '2026-12-22', max: '2027-01-20', disabledDays: ['2026-12-25'] } as const;
  it.each([
    ['', { ok: true, day: null }],
    ['۱۴۰۵/۱۰/۲', { ok: true, day: '2026-12-23' }],
    ['14051001', { ok: true, day: '2026-12-22' }],
    ['۱۴۰۵/۹/۳۰', { ok: false, reason: 'too_early' }],
    ['۱۴۰۵/۱۱/۱', { ok: false, reason: 'too_late' }],
    ['۱۴۰۵/۱۰/۴', { ok: false, reason: 'not_available' }],
    // Two digits for the year are refused: 05 could be 1305 or 1405.
    ['۰۵/۱۰/۰۲', { ok: false, reason: 'format' }],
    ['2026-12-23', { ok: false, reason: 'year' }],
    ['۱۴۰۵/۱۲/۳۰', { ok: false, reason: 'no_such_day' }],
  ])('%j', (text, result) => expect(readDay(text, 'jalali', limits)).toEqual(result));

  it('knows a day from outside', () => {
    expect(isDay('2028-02-29')).toBe(true);
    for (const value of ['2026-02-29', '2026-2-3', '1700-01-01', '', null, 20261223]) {
      expect(isDay(value)).toBe(false);
    }
  });
});

describe('holidays with a fixed solar date', () => {
  it('are the ten days of the official calendar', () => {
    const days = solarHolidays(1405).map(({ day }) => partsOf(day, 'jalali'));
    expect(days.map(({ month, day }) => `${month}/${day}`).join(' ')).toBe(
      '1/1 1/2 1/3 1/4 1/12 1/13 3/14 3/15 11/22 12/29',
    );
    // The same rule in a leap year; its last day is not on the list.
    expect(solarHolidays(1403).at(-1)!.day).toBe(jalali(1403, 12, 29));
    expect(() => solarHolidays(1501)).toThrow(RangeError);
  });
});
