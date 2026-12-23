import { toLatinDigits } from '@/lib/text/digits';
import { addDays, dayFrom, FIRST_DAY, LAST_DAY, parseDay, partsOf, type Day } from '@/lib/time';
import type { DateOrder, DatePlan, DateReading, Reason } from './types';

export type DateResult = { ok: true; day: Day } | { ok: false; reason: Reason };
/** What about a date is unclear: 03/04/2026 or 03/04/05. */
export type DateDoubt = 'yearLast' | 'twoDigitYear';

type Seen =
  { kind: 'done'; result: DateResult } | { kind: DateDoubt; parts: [number, number, number] };

const refuse = (reason: Reason): Seen => ({ kind: 'done', result: { ok: false, reason } });

const REASON_OF = {
  empty: 'date_format',
  format: 'date_format',
  year: 'date_year',
  no_such_day: 'date_no_such_day',
} as const;

const TIME =
  /(?:^|[T ]| - )\d{1,2}:\d{2}(?::\d{2}(?:[.,]\d+)?)?\s*([ap]m)?\s*(z|utc|gmt|[+-]\d{2}:?\d{2})?$/i;

/** No date is longer, and the patterns below are slow with thousands of spaces. */
const LONGEST = 100;

/** Reads what has one meaning. A year of four digits also shows the calendar. */
function look(input: string): Seen {
  if (input.length > LONGEST) return refuse('date_format');
  let text = toLatinDigits(input).normalize('NFKC').trim();
  if (/^\d(?:\.\d+)?e\+?\d+$/i.test(text)) return refuse('date_format');
  const time = TIME.exec(text);
  if (time && time.index > 0) {
    // Midnight in Tehran is the day before in UTC. Only a midnight in UTC is a plain date.
    const midnight = /^[T ]00:00(?::00(?:\.0+)?)?\s*(?:z|utc|gmt|\+00:?00)$/i.test(time[0]);
    if (time[2] && !midnight) return refuse('date_time_zone');
    text = text.slice(0, time.index).trim();
  }

  const numbers = /^(\d{1,4})\s?([/.\-\s])\s?(\d{1,2})\s?\2\s?(\d{1,4})$/.exec(text);
  if (numbers) {
    const [, first, , middle, last] = numbers as unknown as string[];
    const parts: [number, number, number] = [Number(first), Number(middle), Number(last)];
    if (first!.length <= 2 && last!.length <= 2) return { kind: 'twoDigitYear', parts };
    // 03/04/1402 is written day first by everyone. For 03/04/2026 that depends on the country.
    if (first!.length <= 2 && last!.length === 4 && parts[2] >= Number(FIRST_DAY.slice(0, 4))) {
      return { kind: 'yearLast', parts };
    }
  }
  const jalali = parseDay(text, 'jalali');
  if (jalali.ok) return { kind: 'done', result: jalali };
  const gregorian = parseDay(text, 'gregorian');
  if (gregorian.ok) return { kind: 'done', result: gregorian };
  // The reason of the calendar that the year belongs to.
  const closer = jalali.reason === 'no_such_day' ? jalali : gregorian;
  return refuse(REASON_OF[closer.reason]);
}

const POSITIONS: Record<DateOrder, [year: number, month: number, day: number]> = {
  ymd: [0, 1, 2],
  dmy: [2, 1, 0],
  mdy: [2, 0, 1],
};

const READINGS: Record<DateDoubt, readonly DateReading[]> = {
  yearLast: [
    { order: 'dmy', calendar: 'gregorian' },
    { order: 'mdy', calendar: 'gregorian' },
  ],
  twoDigitYear: [
    { order: 'ymd', calendar: 'jalali' },
    { order: 'dmy', calendar: 'jalali' },
    { order: 'dmy', calendar: 'gregorian' },
    { order: 'mdy', calendar: 'gregorian' },
    { order: 'ymd', calendar: 'gregorian' },
  ],
};

export type DateRules = {
  /** The day of today in the zone of the business. */
  today: Day;
  /** False for birthdays: 06 is then never a year that has not come. */
  future: boolean;
};

/** Two digits are the newest year that is possible: at most this year, or ten years from now. */
function fullYear(short: number, calendar: DateReading['calendar'], rules: DateRules): number {
  const newest = partsOf(rules.today, calendar).year + (rules.future ? 10 : 0);
  return newest - ((((newest - short) % 100) + 100) % 100);
}

function readAs(
  parts: readonly [number, number, number],
  { order, calendar }: DateReading,
  rules: DateRules,
): Day | null {
  const [y, m, d] = POSITIONS[order];
  const given = parts[y]!;
  const year = given < 100 ? fullYear(given, calendar, rules) : given;
  const day = dayFrom({ year, month: parts[m]!, day: parts[d]! }, calendar);
  if (!day || day < FIRST_DAY || day > LAST_DAY) return null;
  return !rules.future && given < 100 && day > rules.today ? null : day;
}

/** Reads one date. What the plan does not settle is refused as `date_unclear`. */
export function readDate(text: string, plan: DatePlan, rules: DateRules): DateResult {
  const seen = look(text);
  if (seen.kind === 'done') {
    const { result } = seen;
    // A birthday after tomorrow is a slip; tomorrow is possible in another time zone.
    if (result.ok && !rules.future && result.day > addDays(rules.today, 1)) {
      return { ok: false, reason: 'date_year' };
    }
    return result;
  }
  const reading: DateReading | undefined =
    seen.kind === 'twoDigitYear'
      ? plan.twoDigitYear
      : plan.yearLast && { order: plan.yearLast, calendar: 'gregorian' };
  if (!reading) return { ok: false, reason: 'date_unclear' };
  const day = readAs(seen.parts, reading, rules);
  return day ? { ok: true, day } : { ok: false, reason: 'date_no_such_day' };
}

export type DateQuestion = {
  kind: 'date_reading';
  column: number;
  doubt: DateDoubt;
  /** How many cells wait for the answer. */
  cells: number;
  /** Possible readings, the one that fits most cells first. `fits` counts those. */
  options: { reading: DateReading; fits: number }[];
  /** Cells whose day differs between the readings; `days` has the order of `options`. */
  examples: { row: number; text: string; days: (Day | null)[] }[];
};

type Kept = { row: number; text: string; parts: readonly [number, number, number] };

/** Collects one column; add every value, then ask for the result. It keeps only a few examples. */
export function dateColumn(column: number, rules: DateRules) {
  const doubts: Record<DateDoubt, { cells: number; fits: number[]; examples: Kept[] }> = {
    yearLast: { cells: 0, fits: [0, 0], examples: [] },
    twoDigitYear: { cells: 0, fits: [0, 0, 0, 0, 0], examples: [] },
  };
  return {
    add(row: number, text: string): void {
      const seen = look(text);
      if (seen.kind === 'done') return;
      const doubt = doubts[seen.kind];
      const days = READINGS[seen.kind].map((reading) => readAs(seen.parts, reading, rules));
      doubt.cells += 1;
      days.forEach((day, index) => {
        if (day) doubt.fits[index]! += 1;
      });
      if (doubt.examples.length < 5 && new Set(days).size > 1) {
        doubt.examples.push({ row, text, parts: seen.parts });
      }
    },
    /**
     * `plan` has what the file itself proves: 25/03/2026 shows that the day is first, when no other
     * cell says the opposite. Two digits for the year are always a question.
     */
    result(): { plan: DatePlan; questions: DateQuestion[] } {
      const plan: DatePlan = {};
      const questions: DateQuestion[] = [];
      for (const kind of ['yearLast', 'twoDigitYear'] as const) {
        const { cells, fits, examples } = doubts[kind];
        if (cells === 0) continue;
        const [dayFirst, monthFirst] = fits as [number, number];
        if (kind === 'yearLast' && dayFirst !== monthFirst && Math.max(...fits) === cells) {
          plan.yearLast = dayFirst > monthFirst ? 'dmy' : 'mdy';
          continue;
        }
        const options = READINGS[kind]
          .map((reading, index) => ({ reading, fits: fits[index]! }))
          .filter((option) => option.fits > 0)
          .sort((a, b) => b.fits - a.fits);
        // No reading gives a day, so there is nothing to ask; the cells are refused.
        if (options.length === 0) continue;
        questions.push({
          kind: 'date_reading',
          column,
          doubt: kind,
          cells,
          options,
          examples: examples.map(({ row, text, parts }) => ({
            row,
            text,
            days: options.map(({ reading }) => readAs(parts, reading, rules)),
          })),
        });
      }
      return { plan, questions };
    },
  };
}
