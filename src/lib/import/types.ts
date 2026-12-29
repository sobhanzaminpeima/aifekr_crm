import type { Day } from '@/lib/time';

/** Every reason why a value, a row or a file is refused. The texts for people live in the messages. */
export const REASONS = [
  // The whole file: reading stops here.
  'excel_formula',
  'file_empty',
  'file_binary',
  'file_too_large',
  'too_many_rows',
  'no_cards',
  // One row or card: it is left out, the next one is read.
  'quote_open',
  'quote_text_after',
  'quote_stray',
  'field_too_long',
  'too_many_columns',
  'extra_cells',
  'no_identity',
  'card_open',
  'card_too_large',
  // Left out on purpose; not a mistake in the file.
  'total_row',
  'repeated_header',
  // One value: it is left out, the rest of the row stays.
  'bad_characters',
  'text_too_long',
  'name_without_letters',
  'phone_scientific',
  'phone_extension',
  'phone_not_a_number',
  'phone_invalid',
  'email_invalid',
  'amount_scientific',
  'amount_format',
  'amount_negative',
  'amount_too_precise',
  'amount_too_large',
  'amount_other_currency',
  'amount_unit_unknown',
  'amount_merged',
  'date_unclear',
  'date_format',
  'date_year',
  'date_no_such_day',
  'date_without_year',
  'date_time_zone',
  'too_many_values',
  'card_line',
  'card_encoding',
] as const;
export type Reason = (typeof REASONS)[number];

/** A cell of a table. An Excel reader gives a date cell as the text YYYY-MM-DD, never as a serial. */
export type Cell = string | number | boolean | null;

/** `row` counts from 1, as Excel shows it. `column` counts from 0. */
export type Problem = { row: number; column: number | null; reason: Reason };

export type SourceRow = {
  kind: 'row';
  row: number;
  cells: readonly Cell[];
  /** Columns whose value was copied from the first row of a merged range. */
  copied?: ReadonlySet<number>;
};
/** A row that cannot be read. `cells` is what is left of it, for the error file. */
export type RefusedRow = {
  kind: 'refused';
  row: number;
  column: number | null;
  reason: Reason;
  cells: readonly Cell[];
};
/** The last item: nothing after `row` was read. */
export type Stopped = { kind: 'stopped'; row: number; reason: Reason };
export type SourceItem = SourceRow | RefusedRow | Stopped;

export type Source<T> = Iterable<T> | AsyncIterable<T>;

export const FIELDS = [
  'fullName',
  'firstName',
  'lastName',
  'company',
  'jobTitle',
  'phone',
  'email',
  'birthday',
  'date',
  'amount',
  'tags',
  'city',
  'address',
  'note',
] as const;
export type Field = (typeof FIELDS)[number];

export type DateOrder = 'ymd' | 'dmy' | 'mdy';
export type DateReading = { order: DateOrder; calendar: 'jalali' | 'gregorian' };
/** How the unclear dates of one column are read. What is missing here is refused, not guessed. */
export type DatePlan = {
  /** 03/04/2026 */
  yearLast?: 'dmy' | 'mdy';
  /** 03/04/05 */
  twoDigitYear?: DateReading;
};
export type AmountUnit = 'toman' | 'rial';

export type { Day };
