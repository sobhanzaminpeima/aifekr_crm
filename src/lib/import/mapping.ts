import { z } from 'zod';
import { toLatinDigits } from '@/lib/text/digits';
import { readDate } from './dates';
import type { Table, TableColumn } from './table';
import { FIELDS, type AmountUnit, type DatePlan, type Field } from './types';
import { cleanEmails, cleanPhones } from './values';
import { fieldOfHeader, headerKey, unitOfHeader } from './words';

/** Which column fills which field. A column that is missing is not imported. */
export type Mapping = ReadonlyMap<number, Field>;

export type Suggestion = {
  column: number;
  field: Field;
  /** 0 to 1. Below 0.6 the person should look at it. */
  confidence: number;
  /** What it was seen from. */
  from: 'header' | 'values' | 'both';
};

/** Several columns may hold a phone (mobile and office) or an email; other fields have one. */
export const MANY: ReadonlySet<Field> = new Set(['phone', 'email', 'tags', 'note']);

const RULES = { today: '2026-01-01', future: true } as const;

function shares(sample: readonly string[]) {
  const some = sample.slice(0, 50);
  const share = (test: (text: string) => boolean) =>
    some.length ? some.filter(test).length / some.length : 0;
  const digits = /^[\d\s.,/()+\-\u066b\u066c\u060c]+$/;
  return {
    phone: share((text) => cleanPhones(text).phones.length > 0),
    mobile: share((text) => cleanPhones(text).phones.some(({ kind }) => kind === 'mobile')),
    email: share((text) => cleanEmails(text).emails.length > 0),
    date: share((text) => {
      const read = readDate(text, {}, RULES);
      return read.ok || read.reason === 'date_unclear';
    }),
    number: share((text) => digits.test(toLatinDigits(text))),
    letters: share((text) => /\p{L}{2}/u.test(text)),
  };
}

function suggest({ header, sample }: TableColumn): Omit<Suggestion, 'column'> | null {
  const word = header ? fieldOfHeader(header) : null;
  if (word === 'something_else') return null;
  const share = shares(sample);
  if (!word) {
    if (share.email >= 0.8) return { field: 'email', confidence: 0.8, from: 'values' };
    if (share.mobile >= 0.8) return { field: 'phone', confidence: 0.75, from: 'values' };
    if (share.date >= 0.9 && share.mobile === 0) {
      return { field: 'date', confidence: 0.4, from: 'values' };
    }
    return null;
  }
  const { field, exact } = word;
  const base = exact ? 0.85 : 0.6;
  if (sample.length === 0) return { field, confidence: base - 0.2, from: 'header' };
  const agrees =
    field === 'phone' || field === 'email'
      ? share[field]
      : field === 'birthday' || field === 'date'
        ? share.date
        : field === 'amount'
          ? // «۲ میلیون تومان» has letters too, but always a number.
            Math.max(share.number, 1 - share.phone - share.email) * (share.date > 0.8 ? 0.3 : 1)
          : 1 - Math.max(share.email, share.mobile, field === 'note' ? 0 : share.date);
  if (agrees >= 0.7) return { field, confidence: Math.min(1, base + 0.12), from: 'both' };
  return { field, confidence: agrees >= 0.3 ? base - 0.15 : 0.3, from: 'header' };
}

/** One suggestion for each column that is understood, in the order of the columns. */
export function suggestMapping(table: Table): Suggestion[] {
  const found = table.columns.flatMap((column) => {
    const suggestion = suggest(column);
    return suggestion ? [{ column: column.column, ...suggestion }] : [];
  });
  // «نام» next to «نام خانوادگی» is the first name.
  const has = (field: Field) => found.some((one) => one.field === field);
  if (has('lastName') && !has('firstName')) {
    const name = found.find((one) => one.field === 'fullName');
    if (name) name.field = 'firstName';
  }
  return found.filter(
    (one, index) =>
      MANY.has(one.field) ||
      !found.some(
        (other, place) =>
          other.field === one.field &&
          (other.confidence > one.confidence ||
            (other.confidence === one.confidence && place < index)),
      ),
  );
}

export const toMapping = (list: Iterable<Pick<Suggestion, 'column' | 'field'>>): Mapping =>
  new Map(Array.from(list, ({ column, field }) => [column, field]));

/** What the person said about the columns, by column. */
export type Answers = {
  dates?: ReadonlyMap<number, DatePlan>;
  units?: ReadonlyMap<number, AmountUnit>;
};

const readingSchema = z.object({
  order: z.enum(['ymd', 'dmy', 'mdy']),
  calendar: z.enum(['jalali', 'gregorian']),
});

/** For the JSON column of the database. It has headers only, no values of the file. */
export const savedMappingSchema = z.object({
  version: z.literal(1),
  hasHeader: z.boolean(),
  width: z.number().int().nonnegative(),
  columns: z
    .array(
      z.object({
        column: z.number().int().nonnegative(),
        key: z.string().max(200),
        /** Two columns can have one header; this is the first, the second, … */
        turn: z.number().int().nonnegative(),
        field: z.enum(FIELDS),
        unit: z.enum(['toman', 'rial']).optional(),
        dates: z
          .object({
            yearLast: z.enum(['dmy', 'mdy']).optional(),
            twoDigitYear: readingSchema.optional(),
          })
          .optional(),
      }),
    )
    .max(500),
});
export type SavedMapping = z.infer<typeof savedMappingSchema>;

/** «موبایل» and «موبایل» again: which of the two is this one? */
const turnOf = (table: Table, { column, key }: TableColumn): number =>
  table.columns.filter((other) => other.key === key && other.column < column).length;

export function saveMapping(table: Table, mapping: Mapping, answers: Answers = {}): SavedMapping {
  return {
    version: 1,
    hasHeader: table.headerRow !== null,
    width: table.width,
    columns: table.columns.flatMap((column) => {
      const field = mapping.get(column.column);
      if (!field) return [];
      const unit = answers.units?.get(column.column);
      const dates = answers.dates?.get(column.column);
      return [
        {
          column: column.column,
          key: column.key.slice(0, 200),
          turn: turnOf(table, column),
          field,
          ...(unit && { unit }),
          ...(dates && { dates }),
        },
      ];
    }),
  };
}

export type Applied = {
  /** same: every saved column was found. similar: most of them. different: do not use it. */
  fit: 'same' | 'similar' | 'different';
  mapping: Mapping;
  /** Fields whose column is not in this file. */
  missing: Field[];
  /** Earlier answers, to fill in the questions of this file. Show them; do not skip the question. */
  answers: Answers;
};

/** Finds the saved columns by their header, also in another order. Without headers, by place. */
export function applyMapping(saved: SavedMapping, table: Table): Applied {
  const mapping = new Map<number, Field>();
  const dates = new Map<number, DatePlan>();
  const units = new Map<number, AmountUnit>();
  const missing: Field[] = [];
  const hasHeader = table.headerRow !== null;
  const comparable = saved.hasHeader === hasHeader && (hasHeader || saved.width === table.width);
  for (const one of saved.columns) {
    const column =
      comparable &&
      table.columns.find((other) =>
        hasHeader && one.key
          ? other.key === one.key && turnOf(table, other) === one.turn
          : other.column === one.column && (!hasHeader || !other.key),
      );
    if (!column) {
      missing.push(one.field);
      continue;
    }
    mapping.set(column.column, one.field);
    if (one.dates) dates.set(column.column, one.dates);
    if (one.unit) units.set(column.column, one.unit);
  }
  const share = saved.columns.length ? mapping.size / saved.columns.length : 0;
  const fit = share === 1 ? 'same' : share >= 0.6 ? 'similar' : 'different';
  return { fit, mapping, missing, answers: { dates, units } };
}

export { headerKey, unitOfHeader };
