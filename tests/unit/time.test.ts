import { describe, expect, it } from 'vitest';
import {
  addDays,
  dayFrom,
  dayIn,
  FIRST_DAY,
  formatDay,
  formatTime,
  instantOf,
  isJalaliLeapYear,
  isTimeZone,
  JALALI_YEARS,
  LAST_DAY,
  monthLength,
  parseDay,
  partsOf,
  periodDays,
  periodRange,
  startOfDay,
  weekdayOf,
  type Day,
} from '@/lib/time';

const TEHRAN = 'Asia/Tehran';

describe('Jalali calendar', () => {
  it('is equal to the calendar of Intl on every day of the supported years', () => {
    const intl = new Intl.DateTimeFormat('en-u-ca-persian-nu-latn', {
      timeZone: 'UTC',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    });
    let days = 0;
    for (let day = FIRST_DAY; day <= LAST_DAY; day = addDays(day, 1)) {
      const { year, month, day: date } = partsOf(day, 'jalali');
      const expected = intl.format(new Date(day)); // "10/2/1405 AP"
      if (!expected.startsWith(`${month}/${date}/${year}`)) expect(expected, day).toBe(year);
      if (dayFrom({ year, month, day: date }, 'jalali') !== day) expect(day).toBe('round trip');
      days += 1;
    }
    expect(partsOf(FIRST_DAY, 'jalali')).toEqual({ year: JALALI_YEARS.min, month: 1, day: 1 });
    expect(partsOf(LAST_DAY, 'jalali')).toMatchObject({ year: JALALI_YEARS.max, month: 12 });
    expect(partsOf(addDays(LAST_DAY, 1 - 30), 'jalali').year).toBe(1500);
    expect(days).toBe(109_938);
  }, 30_000);

  it('knows leap years and the end of Esfand', () => {
    const leap = [1399, 1403, 1408, 1412, 1416, 1420, 1424, 1428, 1432, 1436, 1441];
    const found = Array.from({ length: 43 }, (_, index) => 1399 + index).filter(isJalaliLeapYear);
    expect(found).toEqual(leap);
    expect(dayFrom({ year: 1403, month: 12, day: 30 }, 'jalali')).toBe('2025-03-20');
    expect(dayFrom({ year: 1404, month: 12, day: 30 }, 'jalali')).toBeNull();
    expect(monthLength(1404, 12, 'jalali')).toBe(29);
    expect(monthLength(2028, 2, 'gregorian')).toBe(29);
  });

  it('refuses days outside the supported years', () => {
    expect(dayFrom({ year: 1199, month: 12, day: 1 }, 'jalali')).toBeNull();
    expect(dayFrom({ year: 1501, month: 1, day: 1 }, 'jalali')).toBeNull();
    expect(() => partsOf('1800-01-01', 'jalali')).toThrow(RangeError);
  });
});

describe('periods', () => {
  it('starts the week on Saturday', () => {
    expect(weekdayOf('2026-12-23')).toBe(4); // Wednesday
    expect(periodDays('2026-12-23', 'week', 'jalali')).toEqual({
      from: '2026-12-19',
      next: '2026-12-26',
    });
    expect(periodDays('2026-12-19', 'week', 'jalali').from).toBe('2026-12-19');
    expect(periodDays('2026-12-25', 'week', 'gregorian').from).toBe('2026-12-19');
  });

  it.each([
    ['2026-12-23', 'month', 'jalali', '2026-12-22', '2027-01-21'], // Dey 1405
    ['2025-03-20', 'month', 'jalali', '2025-02-19', '2025-03-21'], // 30 Esfand of a leap year
    ['2026-12-23', 'year', 'jalali', '2026-03-21', '2027-03-21'],
    ['2025-03-20', 'year', 'jalali', '2024-03-20', '2025-03-21'], // 366 days
    ['2026-12-23', 'month', 'gregorian', '2026-12-01', '2027-01-01'],
    ['2028-02-29', 'year', 'gregorian', '2028-01-01', '2029-01-01'],
  ] as const)('%s: %s in the %s calendar', (day, period, calendar, from, next) =>
    expect(periodDays(day, period, calendar)).toEqual({ from, next }),
  );

  it('gives instants in the zone of the business', () => {
    expect(periodRange('2026-12-23', 'month', { zone: TEHRAN, calendar: 'jalali' })).toEqual({
      from: new Date('2026-12-21T20:30:00Z'),
      until: new Date('2027-01-20T20:30:00Z'),
    });
  });
});

describe('time zones', () => {
  it('changes the day at midnight of the zone, not of UTC', () => {
    expect(dayIn(new Date('2026-12-22T20:29:59.999Z'), TEHRAN)).toBe('2026-12-22');
    expect(dayIn(new Date('2026-12-22T20:30:00Z'), TEHRAN)).toBe('2026-12-23');
    expect(dayIn(new Date('2026-12-23T01:00:00Z'), 'America/New_York')).toBe('2026-12-22');
    // The new Jalali year begins at this moment.
    expect(formatDay(dayIn(new Date('2027-03-20T20:29:59Z'), TEHRAN), 'fa')).toBe('۲۹ اسفند ۱۴۰۵');
    expect(formatDay(dayIn(new Date('2027-03-20T20:30:00Z'), TEHRAN), 'fa')).toBe('۱ فروردین ۱۴۰۶');
  });

  it('has days of 23 and 25 hours where the clock changes', () => {
    const hours = (day: Day, zone: string) =>
      (startOfDay(addDays(day, 1), zone).getTime() - startOfDay(day, zone).getTime()) / 3_600_000;
    expect(hours('2026-03-29', 'Europe/Berlin')).toBe(23);
    expect(hours('2026-10-25', 'Europe/Berlin')).toBe(25);
    expect(hours('2026-06-01', 'Europe/Berlin')).toBe(24);
    // Tehran had daylight saving until 2022, and changed at midnight.
    expect(hours('2022-03-22', TEHRAN)).toBe(23);
    expect(hours('2022-09-21', TEHRAN)).toBe(25);
    expect(hours('2026-03-22', TEHRAN)).toBe(24);
  });

  it('finds the first moment of a day without 00:00', () => {
    expect(startOfDay('2022-03-22', TEHRAN)).toEqual(new Date('2022-03-21T20:30:00Z'));
    expect(formatTime(startOfDay('2022-03-22', TEHRAN), 'en', TEHRAN)).toBe('01:00');
    // The clock went from 23:30 to 00:30.
    expect(startOfDay('1919-03-31', 'America/Toronto')).toEqual(new Date('1919-03-31T04:30:00Z'));
    // 00:00 came twice; the first one counts.
    expect(startOfDay('2026-11-01', 'America/Havana')).toEqual(new Date('2026-11-01T04:00:00Z'));
  });

  it('turns a wall time into an instant, also in the lost and the repeated hour', () => {
    const berlin = (day: Day, time: string) => instantOf(day, time, 'Europe/Berlin').toISOString();
    expect(berlin('2026-07-01', '12:00')).toBe('2026-07-01T10:00:00.000Z');
    expect(berlin('2026-03-29', '02:30')).toBe('2026-03-29T01:30:00.000Z'); // shown as 03:30
    expect(berlin('2026-10-25', '02:30')).toBe('2026-10-25T00:30:00.000Z'); // the first 02:30
    expect(() => berlin('2026-10-25', '25:00')).toThrow(RangeError);
  });

  it('knows zone names', () => {
    expect(isTimeZone(TEHRAN)).toBe(true);
    expect(isTimeZone('Asia/Nowhere')).toBe(false);
  });
});

describe('showing', () => {
  it.each([
    ['fa', 'short', undefined, '۱۴۰۵/۱۰/۰۲'],
    ['fa', 'medium', undefined, '۲ دی ۱۴۰۵'],
    ['fa', 'long', undefined, 'چهارشنبه ۲ دی ۱۴۰۵'],
    ['fa', 'medium', 'gregorian', '۲۳ دسامبر ۲۰۲۶'],
    ['en', 'short', undefined, '2026-12-23'],
    ['en', 'long', undefined, 'Wednesday 23 December 2026'],
    ['en', 'medium', 'jalali', '2 Dey 1405'],
  ] as const)('%s %s %s', (locale, style, calendar, text) =>
    expect(formatDay('2026-12-23', locale, style, calendar)).toBe(text),
  );
});

describe('typed dates', () => {
  it.each([
    '۱۴۰۵/۱۰/۰۲',
    '1405/10/2',
    '1405-10-02',
    '١٤٠٥.١٠.٢',
    ' 1405 / 10 / 2 ',
    '14051002',
    '۲/۱۰/۱۴۰۵',
    '۲ دی ۱۴۰۵',
    '۲ دي ۱۴۰۵',
    '2 Dey 1405',
  ])('reads %j', (input) =>
    expect(parseDay(input, 'jalali')).toEqual({ ok: true, day: '2026-12-23' }),
  );

  it('reads Gregorian dates', () => {
    for (const input of ['2026-12-23', '23 December 2026', '۲۳ دسامبر ۲۰۲۶']) {
      expect(parseDay(input, 'gregorian')).toEqual({ ok: true, day: '2026-12-23' });
    }
  });

  it.each([
    ['', 'jalali', 'empty'],
    ['فردا', 'jalali', 'format'],
    ['1405/10-02', 'jalali', 'format'],
    ['05/10/02', 'jalali', 'format'],
    ['2 ناماه 1405', 'jalali', 'format'],
    ['2/10/2026', 'gregorian', 'format'],
    ['2026/12/23', 'jalali', 'year'],
    ['1405/10/02', 'gregorian', 'year'],
    ['1404/12/30', 'jalali', 'no_such_day'],
    ['1405/07/31', 'jalali', 'no_such_day'],
    ['1405/13/01', 'jalali', 'no_such_day'],
    ['1405/00/10', 'jalali', 'no_such_day'],
    ['2026-02-29', 'gregorian', 'no_such_day'],
  ] as const)('refuses %j (%s): %s', (input, calendar, reason) =>
    expect(parseDay(input, calendar)).toEqual({ ok: false, reason }),
  );
});
