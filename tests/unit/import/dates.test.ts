import { describe, expect, it } from 'vitest';
import { dateColumn, readDate } from '@/lib/import';

const rules = { today: '2026-12-23', future: true } as const;
const past = { ...rules, future: false };

describe('dates with one meaning', () => {
  it.each([
    ['۱۴۰۵/۱۰/۰۲', '2026-12-23'],
    ['١٤٠٥-١٠-٠٢', '2026-12-23'],
    ['1405.10.2', '2026-12-23'],
    ['14051002', '2026-12-23'],
    ['۲/۱۰/۱۴۰۵', '2026-12-23'],
    ['۲ دی ۱۴۰۵', '2026-12-23'],
    ['2026-12-23', '2026-12-23'],
    ['23 December 2026', '2026-12-23'],
    ['1405/10/02 14:30', '2026-12-23'],
    ['2026-12-23T00:00:00.000Z', '2026-12-23'],
    ['2026-12-23 2:05:10 PM', '2026-12-23'],
  ])('reads %s', (text, day) => expect(readDate(text, {}, rules)).toEqual({ ok: true, day }));

  it.each([
    ['1405/12/30', 'date_no_such_day'],
    ['2026-02-29', 'date_no_such_day'],
    ['3026-02-01', 'date_year'],
    ['2026-12-22T20:30:00Z', 'date_time_zone'],
    ['46379', 'date_format'],
    ['فردا', 'date_format'],
    ['03/04/2026', 'date_unclear'],
    ['03/04/05', 'date_unclear'],
    ['۰۳/۰۴/۰۵', 'date_unclear'],
  ])('refuses %s with %s', (text, reason) =>
    expect(readDate(text, {}, rules)).toEqual({ ok: false, reason }),
  );

  it('refuses a birthday that has not come', () =>
    expect(readDate('2030-01-01', {}, past)).toEqual({ ok: false, reason: 'date_year' }));
});

function ask(texts: string[], which: typeof rules | typeof past = rules) {
  const column = dateColumn(4, which);
  texts.forEach((text, index) => column.add(index + 2, text));
  return column.result();
}

describe('unclear columns', () => {
  it('asks about two digits for the year, with examples', () => {
    const { plan, questions } = ask(['1405/10/02', '03/04/05', '13/04/05']);
    expect(plan).toEqual({});
    expect(questions).toEqual([
      {
        kind: 'date_reading',
        column: 4,
        doubt: 'twoDigitYear',
        cells: 2,
        options: [
          { reading: { order: 'ymd', calendar: 'jalali' }, fits: 2 },
          { reading: { order: 'dmy', calendar: 'jalali' }, fits: 2 },
          { reading: { order: 'dmy', calendar: 'gregorian' }, fits: 2 },
          { reading: { order: 'ymd', calendar: 'gregorian' }, fits: 2 },
          { reading: { order: 'mdy', calendar: 'gregorian' }, fits: 1 },
        ],
        examples: [
          {
            row: 3,
            text: '03/04/05',
            days: ['2024-06-25', '2026-06-24', '2005-04-03', '2003-04-05', '2005-03-04'],
          },
          expect.objectContaining({ row: 4, text: '13/04/05' }),
        ],
      },
    ]);
  });

  it('asks about 03/04/2026 only when no cell shows the order', () => {
    expect(ask(['03/04/2026', '05/06/2026']).questions).toMatchObject([
      { doubt: 'yearLast', cells: 2, options: [{ fits: 2 }, { fits: 2 }] },
    ]);
    expect(ask(['03/04/2026', '25/06/2026'])).toEqual({ plan: { yearLast: 'dmy' }, questions: [] });
    expect(ask(['03/04/2026', '06/25/2026'])).toEqual({ plan: { yearLast: 'mdy' }, questions: [] });
    // The cells contradict each other: two files were put together.
    expect(ask(['25/06/2026', '06/25/2026']).questions).toHaveLength(1);
  });

  it('reads with the answer, and only then', () => {
    const twoDigitYear = { order: 'ymd', calendar: 'jalali' } as const;
    expect(readDate('70/02/31', { twoDigitYear }, past)).toEqual({ ok: true, day: '1991-05-21' });
    expect(readDate('03/04/05', { yearLast: 'dmy' }, rules)).toMatchObject({ ok: false });
    expect(readDate('70/13/31', { twoDigitYear }, past)).toEqual({
      ok: false,
      reason: 'date_no_such_day',
    });
    expect(readDate('03/04/2026', { yearLast: 'mdy' }, rules)).toEqual({
      ok: true,
      day: '2026-03-04',
    });
  });

  it('never puts the year of a birthday in the future', () => {
    const twoDigitYear = { order: 'ymd', calendar: 'jalali' } as const;
    expect(readDate('06/01/01', { twoDigitYear }, rules)).toEqual({ ok: true, day: '2027-03-21' });
    expect(readDate('06/01/01', { twoDigitYear }, past)).toEqual({ ok: true, day: '1927-03-22' });
  });
});
