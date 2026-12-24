import type { CountryCode } from 'libphonenumber-js/max';
import type { CurrencyCode, Money } from '@/lib/money';
import { cleanLine, cleanText } from '@/lib/text/normalize';
import { cellLine, cellText } from './cell';
import { dateColumn, readDate, type DateQuestion } from './dates';
import type { Answers, Mapping } from './mapping';
import { dataRow, type Table } from './table';
import type {
  AmountUnit,
  Cell,
  DatePlan,
  Day,
  Problem,
  Reason,
  RefusedRow,
  Source,
  SourceItem,
  SourceRow,
  Stopped,
} from './types';
import {
  cleanAmount,
  cleanEmails,
  cleanName,
  cleanPhones,
  cleanTags,
  isDamaged,
  TEXT_LIMITS,
  type CleanPhone,
} from './values';
import { RIAL, TOMAN, unitOfHeader, wordKey } from './words';

export type UnitQuestion = {
  kind: 'amount_unit';
  column: number;
  /** Cells that do not say their unit. */
  cells: number;
  examples: { row: number; text: string }[];
};
export type Question = DateQuestion | UnitQuestion;

export type ImportSettings = {
  /** The day of today in the zone of the business. */
  today: Day;
  country?: CountryCode;
  currency?: CurrencyCode;
  allowNegative?: boolean;
};

/** Everything that is needed to clean rows. Build it with `inspectRows`. */
export type Plan = {
  table: Table;
  mapping: Mapping;
  dates: ReadonlyMap<number, DatePlan>;
  units: ReadonlyMap<number, AmountUnit>;
};

const saysUnit = (text: string) =>
  text.split(/[^\p{L}\p{M}\u200c]+/u).some((word) => {
    const key = wordKey(word.normalize('NFKC'));
    return TOMAN.has(key) || RIAL.has(key);
  });

/**
 * First pass over the whole file: finds what must be asked. An unclear date can stand in the last
 * row, so a sample is not enough. Rows without an answer are not guessed but refused.
 */
export async function inspectRows(
  source: Source<SourceItem | { kind: 'start' }>,
  table: Table,
  mapping: Mapping,
  settings: ImportSettings,
  answers: Answers = {},
): Promise<{ plan: Plan; questions: Question[]; rows: number; stopped: Stopped | null }> {
  const dateColumns = new Map<number, ReturnType<typeof dateColumn>>();
  const units = new Map<number, AmountUnit>();
  const unitQuestions = new Map<number, UnitQuestion>();
  for (const [column, field] of mapping) {
    if (field === 'birthday' || field === 'date') {
      const rules = { today: settings.today, future: field === 'date' };
      dateColumns.set(column, dateColumn(column, rules));
    }
    if (field === 'amount' && (settings.currency ?? 'IRR') === 'IRR') {
      const header = table.columns.find((one) => one.column === column)?.header ?? '';
      const unit = answers.units?.get(column) ?? unitOfHeader(header);
      if (unit) units.set(column, unit);
      else unitQuestions.set(column, { kind: 'amount_unit', column, cells: 0, examples: [] });
    }
  }

  let rows = 0;
  let stopped: Stopped | null = null;
  for await (const item of source) {
    if (item.kind === 'stopped') stopped = item;
    if (item.kind !== 'row' || dataRow(table, item)?.kind !== 'data') continue;
    rows += 1;
    for (const [column, one] of dateColumns) {
      const text = cellLine(item.cells[column]);
      if (text) one.add(item.row, text);
    }
    for (const [column, question] of unitQuestions) {
      const text = cellLine(item.cells[column]);
      if (!text || saysUnit(text)) continue;
      question.cells += 1;
      if (question.examples.length < 5) question.examples.push({ row: item.row, text });
    }
  }

  const dates = new Map<number, DatePlan>();
  const questions: Question[] = [];
  for (const [column, one] of dateColumns) {
    const { plan, questions: open } = one.result();
    const answer = answers.dates?.get(column);
    dates.set(column, { ...plan, ...answer });
    questions.push(...open.filter(({ doubt }) => !answer?.[doubt]));
  }
  for (const question of unitQuestions.values()) if (question.cells > 0) questions.push(question);
  questions.sort((a, b) => a.column - b.column);
  return { plan: { table, mapping, dates, units }, questions, rows, stopped };
}

export type CleanValues = {
  fullName?: string;
  firstName?: string;
  lastName?: string;
  company?: string;
  jobTitle?: string;
  city?: string;
  address?: string;
  note?: string;
  phones: CleanPhone[];
  emails: string[];
  tags: string[];
  birthday?: Day;
  date?: Day;
  amount?: Money;
};

/**
 * `good`: everything was read. `partial`: the row can be saved without the values in `problems`.
 * `refused`: nothing says who this is.
 */
export type CleanRow = {
  kind: 'clean';
  row: number;
  status: 'good' | 'partial' | 'refused';
  values: CleanValues;
  problems: Problem[];
  /** The row as it stood in the file, for the error file. */
  cells: readonly Cell[];
};

/** Cleans one row of data. */
export function cleanRow(source: SourceRow, plan: Plan, settings: ImportSettings): CleanRow {
  const values: CleanValues = { phones: [], emails: [], tags: [] };
  const problems: Problem[] = [];
  const report = (column: number | null, reasons: readonly Reason[]) => {
    for (const reason of reasons) problems.push({ row: source.row, column, reason });
  };
  const setText = (
    column: number,
    field: 'jobTitle' | 'city' | 'address' | 'note' | 'company',
    raw: string,
  ) => {
    const text = field === 'note' ? cleanText(raw) : cleanLine(raw);
    const limit = field === 'note' ? TEXT_LIMITS.note : TEXT_LIMITS.line;
    if (isDamaged(text)) return report(column, ['bad_characters']);
    if (text.length > limit) return report(column, ['text_too_long']);
    // Two columns can both be notes.
    values[field] = field === 'note' && values.note ? `${values.note}\n${text}` : text;
  };

  for (const [column, field] of plan.mapping) {
    const line = cellLine(source.cells[column]);
    if (!line) continue;
    const raw = cellText(source.cells[column]);
    if (raw.includes('\ufffd')) {
      report(column, ['bad_characters']);
      continue;
    }
    switch (field) {
      case 'phone': {
        const { phones, reasons } = cleanPhones(raw, settings.country);
        for (const phone of phones) {
          if (!values.phones.some(({ e164 }) => e164 === phone.e164)) values.phones.push(phone);
        }
        report(column, reasons);
        break;
      }
      case 'email': {
        const { emails, reasons } = cleanEmails(raw);
        values.emails = [...new Set([...values.emails, ...emails])];
        report(column, reasons);
        break;
      }
      case 'tags': {
        const { tags, reasons } = cleanTags([...values.tags, raw].join('\n'));
        values.tags = tags;
        report(column, reasons);
        break;
      }
      case 'amount': {
        if (source.copied?.has(column)) {
          report(column, ['amount_merged']);
          break;
        }
        const result = cleanAmount(line, {
          currency: settings.currency ?? 'IRR',
          unit: plan.units.get(column) ?? null,
          allowNegative: settings.allowNegative,
        });
        if (result.ok) values.amount = result.money;
        else report(column, [result.reason]);
        break;
      }
      case 'birthday':
      case 'date': {
        const rules = { today: settings.today, future: field === 'date' };
        const result = readDate(line, plan.dates.get(column) ?? {}, rules);
        if (result.ok) values[field] = result.day;
        else report(column, [result.reason]);
        break;
      }
      case 'fullName':
      case 'firstName':
      case 'lastName': {
        const result = cleanName(line);
        if (result.ok) values[field] = result.text;
        else report(column, [result.reason]);
        break;
      }
      default:
        setText(column, field, raw);
    }
  }

  // An unquoted comma inside a cell moves everything after it, so such a row cannot be trusted.
  const extra = source.cells.findIndex(
    (cell, index) => index >= plan.table.width && cellLine(cell) !== '',
  );
  const moved = extra >= 0 && plan.table.headerRow !== null;
  if (moved) report(extra, ['extra_cells']);

  const { fullName, firstName, lastName, company, phones, emails } = values;
  const known = fullName || firstName || lastName || company || phones.length || emails.length;
  if (!known) report(null, ['no_identity']);
  const status = !known || moved ? 'refused' : problems.length ? 'partial' : 'good';
  return { kind: 'clean', row: source.row, status, values, problems, cells: source.cells };
}

export type CleanItem =
  | CleanRow
  | RefusedRow
  | Stopped
  /** A total or a header that was printed again: for the count, not for the error file. */
  | { kind: 'skipped'; row: number; reason: Reason };

/** Second pass: every row below the header, cleaned. Nothing is kept in memory. */
export async function* cleanRows(
  source: Source<SourceItem | { kind: 'start' }>,
  plan: Plan,
  settings: ImportSettings,
): AsyncGenerator<CleanItem> {
  for await (const item of source) {
    if (item.kind === 'start') continue;
    if (item.kind === 'stopped') yield item;
    else if (item.kind === 'refused') {
      if (item.row >= plan.table.firstDataRow) yield item;
    } else {
      const data = dataRow(plan.table, item);
      if (data?.kind === 'data') yield cleanRow(item, plan, settings);
      else if (data) yield { kind: 'skipped', row: item.row, reason: data.problem.reason };
    }
  }
}
