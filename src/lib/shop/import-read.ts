import { z } from 'zod';
import { AppError } from '@/lib/errors';
import {
  cleanAmount,
  dataRow,
  headerKey,
  readCsv,
  REASONS,
  SAMPLE_ROWS,
  understandTable,
  unitOfHeader,
  type AmountUnit,
  type Cell,
  type Encoding,
  type Problem,
  type SourceItem,
  type SourceRow,
  type Table,
} from '@/lib/import';
import { cellLine, cellText } from '@/lib/import/cell';
import { wordKey } from '@/lib/import/words';
import { readExcel } from '@/lib/import/xlsx';
import type { CurrencyCode } from '@/lib/money';
import { toLatinDigits } from '@/lib/text/digits';
import { cleanText, searchText } from '@/lib/text/normalize';
import { code } from './common';
import { isPrice } from './pricing';
import words from './product-words.json' with { type: 'json' };

// Files with goods, read with the same tools as files with customers. The text of a file is data,
// never an instruction. Nothing here touches the database.

export const PRODUCT_FIELDS = [
  'name',
  'sku',
  'barcode',
  'price',
  'compareAt',
  'cost',
  'stock',
  'category',
  'option',
  'description',
  'image',
] as const;
export type ProductField = (typeof PRODUCT_FIELDS)[number];
const MONEY: ReadonlySet<ProductField> = new Set(['price', 'compareAt', 'cost']);
export const MAX_ROWS = 10_000;
const MAX_OPTIONS = 3;

export const PRODUCT_REASONS = [
  ...REASONS,
  // The row is left out.
  'product_unknown',
  'price_missing',
  'repeated_code',
  'repeated_row',
  'option_missing',
  'other_code',
  'other_options',
  'too_many_variants',
  // Only this value is left out.
  'code_format',
  'code_scientific',
  'code_taken',
  'stock_format',
  'stock_merged',
  'compare_price',
] as const;
export type ProductReason = (typeof PRODUCT_REASONS)[number];
export type ProductProblem = Omit<Problem, 'reason'> & { reason: ProductReason };
export const productProblems = z.array(
  z.strictObject({
    row: z.int().positive(),
    column: z.int().nonnegative().nullable(),
    reason: z.enum(PRODUCT_REASONS),
  }),
);

const money = z.string().regex(/^\d{1,18}$/);
/** One row of the file as it stands in the database until it is imported. */
export const productRow = z.strictObject({
  name: z.string().min(1).max(200).optional(),
  sku: code(40).optional(),
  barcode: code(40).optional(),
  price: money.optional(),
  compareAt: money.optional(),
  cost: money.optional(),
  stock: z.int().min(0).max(999_999).optional(),
  /** From the outside in, two levels at most. */
  category: z.array(z.string().min(1).max(80)).max(2).optional(),
  options: z
    .array(z.strictObject({ name: z.string().min(1).max(40), value: z.string().min(1).max(40) }))
    .max(MAX_OPTIONS),
  description: z.string().max(2_000).optional(),
  image: z.string().max(200).optional(),
});
export type ProductRow = z.output<typeof productRow>;
export type ProductLine = {
  row: number;
  data: ProductRow | null;
  problems: ProductProblem[];
  original: readonly Cell[];
};
export type ProductColumn = { column: number; field: ProductField };
export type ProductPreview = {
  headers: string[];
  columns: ProductColumn[];
  /** For the next file with the same titles. It has titles only, no values of the file. */
  saved: SavedColumns;
  /** Nobody has said yet what a price without a word means: toman or rial. */
  asksUnit: boolean;
  lines: ProductLine[];
  skipped: number;
};
export const savedColumns = z
  .array(z.strictObject({ key: z.string().min(1).max(200), field: z.enum(PRODUCT_FIELDS) }))
  .max(500);
export type SavedColumns = z.output<typeof savedColumns>;

const WHOLE = new Map<string, ProductField>();
const PARTS: [string, ProductField][] = [];
for (const field of PRODUCT_FIELDS) {
  for (const word of words.fields[field].whole) WHOLE.set(wordKey(word), field);
  for (const word of words.fields[field].part) PARTS.push([wordKey(word), field]);
}
PARTS.sort(([a], [b]) => b.length - a.length);
const SOLD_OUT = new Set(words.soldOut.map(wordKey));

export function productField(header: string): ProductField | null {
  const key = headerKey(header);
  if (!key || key.length > 60) return null;
  return WHOLE.get(key) ?? PARTS.find(([word]) => key.includes(word))?.[1] ?? null;
}

/** One column for each field, up to three for the options; the first one wins. */
function suggest(table: Table, saved: SavedColumns): ProductColumn[] {
  const before = new Map(saved.map(({ key, field }) => [key, field]));
  const found: ProductColumn[] = [];
  const count = (field: ProductField) => found.filter((one) => one.field === field).length;
  for (const { column, header, key } of table.columns) {
    if (!header) continue;
    const field = before.get(key) ?? productField(header);
    if (field && count(field) < (field === 'option' ? MAX_OPTIONS : 1))
      found.push({ column, field });
  }
  // The usual price is the price where no other one stands.
  const usual = found.find((one) => one.field === 'compareAt');
  if (usual && !count('price')) usual.field = 'price';
  return found;
}

/** 9.12E+12: a spreadsheet threw digits away. Nobody can bring them back. */
const SCIENTIFIC = /^\d+(?:[.,]\d+)?e\+?\d+$/i;

type Clean<T> = { value?: T; reason?: ProductReason };

function cleanCode(text: string): Clean<string> {
  const plain = toLatinDigits(text).replace(/^(\d+)\.0+$/, '$1');
  if (SCIENTIFIC.test(plain)) return { reason: 'code_scientific' };
  const read = code(40).safeParse(plain);
  return read.success ? { value: read.data } : { reason: 'code_format' };
}

function cleanStock(cell: Cell | undefined): Clean<number> {
  const text = cellText(cell).trim();
  if (SOLD_OUT.has(wordKey(text)) && wordKey(text)) return { value: 0 };
  if (!cellLine(cell)) return {};
  const plain = toLatinDigits(text).replace(/(?<=\d)[,\u066c\u060c](?=\d{3}(?:\D|$))/g, '');
  const number = /^(\d{1,6})(?:[.\u066b]0+)?$/.exec(plain)?.[1];
  return number === undefined ? { reason: 'stock_format' } : { value: Number(number) };
}

type Reading = { currency: CurrencyCode; unit: AmountUnit | null };

function readRow(
  source: SourceRow,
  columns: readonly (ProductColumn & { header: string })[],
  { currency, unit }: Reading,
): ProductLine {
  const { row, cells } = source;
  const problems: ProductProblem[] = [];
  const data: ProductRow = { options: [] };
  for (const { column, field, header } of columns) {
    const line = cellLine(cells[column]);
    const refuse = (reason: ProductReason) => problems.push({ row, column, reason });
    if (field === 'stock') {
      const { value, reason } = cleanStock(cells[column]);
      // One number over three rows is not three times the stock.
      if (value !== undefined && source.copied?.has(column)) refuse('stock_merged');
      else if (reason) refuse(reason);
      else if (value !== undefined) data.stock = value;
      continue;
    }
    if (!line) continue;
    if (line.includes('\ufffd')) {
      refuse('bad_characters');
      continue;
    }
    if (MONEY.has(field)) {
      const read = cleanAmount(line, { currency, unit: unitOfHeader(header) ?? unit });
      if (!read.ok) refuse(read.reason);
      else if (!isPrice(read.money.amount, currency)) refuse('amount_too_large');
      else data[field as 'price' | 'compareAt' | 'cost'] = read.money.amount.toString();
    } else if (field === 'sku' || field === 'barcode') {
      const { value, reason } = cleanCode(line);
      if (reason) refuse(reason);
      else data[field] = value;
    } else if (field === 'option') {
      if (line.length > 40 || header.length > 40) refuse('text_too_long');
      else data.options.push({ name: header, value: line });
    } else if (field === 'category') {
      const path = line
        .split('>')
        .map((part) => part.trim())
        .filter(Boolean);
      if (path.length > 2 || path.some((part) => part.length > 80)) refuse('text_too_long');
      else if (path.length) data.category = path;
    } else if (field === 'description') {
      const text = cleanText(cellText(cells[column]));
      if (text.length > 2_000) refuse('text_too_long');
      else data.description = text;
    } else if (line.length > 200) refuse('text_too_long');
    else if (field === 'name' && !searchText(line)) refuse('name_without_letters');
    else data[field as 'name' | 'image'] = line;
  }
  // A shop that writes only the usual price sells at it.
  if (data.price === undefined && data.compareAt !== undefined) {
    data.price = data.compareAt;
    delete data.compareAt;
  }
  if (
    data.compareAt !== undefined &&
    data.price !== undefined &&
    BigInt(data.compareAt) <= BigInt(data.price)
  ) {
    if (BigInt(data.compareAt) < BigInt(data.price))
      problems.push({ row, column: null, reason: 'compare_price' });
    delete data.compareAt;
  }
  return { row, data, problems, original: cells };
}

/** The same product: the same name, however its letters are written. */
export const nameKey = (data: ProductRow) => searchText(data.name ?? '');
/** «رنگ» and «سايز» in the order of the columns. */
export const optionNames = (data: ProductRow) => data.options.map(({ name }) => searchText(name));
const valuesKey = (data: ProductRow) =>
  JSON.stringify(data.options.map(({ name, value }) => [searchText(name), searchText(value)]));

/** What can be seen without the database: rows that say one thing twice, or do not say enough. */
export function checkRows(lines: readonly ProductLine[]): void {
  const refuse = (line: ProductLine, reason: ProductReason) => {
    line.problems.push({ row: line.row, column: null, reason });
    line.data = null;
  };
  let last: string | undefined;
  for (const { data } of lines) {
    if (!data) continue;
    // Many sheets write the name only next to the first size.
    if (data.name) last = data.name;
    else if (last && data.options.length) data.name = last;
  }
  const names = new Map<string, Set<string>>();
  for (const { data } of lines)
    if (data?.name && data.options.length) {
      const all = names.get(nameKey(data)) ?? new Set<string>();
      for (const name of optionNames(data)) all.add(name);
      names.set(nameKey(data), all);
    }
  const seen = new Set<string>();
  const isNew = (key: string) => !seen.has(key) && seen.add(key);
  for (const line of lines) {
    const { data } = line;
    if (!data) continue;
    if (!data.name && !data.sku && !data.barcode) refuse(line, 'product_unknown');
    else if (
      new Set(optionNames(data)).size !== data.options.length ||
      (data.name && data.options.length !== (names.get(nameKey(data))?.size ?? 0))
    )
      refuse(line, 'option_missing');
    else if (
      (data.sku && !isNew(`sku:${data.sku}`)) ||
      (data.barcode && !isNew(`barcode:${data.barcode}`))
    )
      refuse(line, 'repeated_code');
    else if (
      data.name &&
      (data.options.length || !data.sku) &&
      !isNew(`row:${nameKey(data)}:${valuesKey(data)}`)
    )
      refuse(line, 'repeated_row');
  }
}

export type ProductFile = {
  bytes: Uint8Array;
  format: 'csv' | 'xlsx';
  encoding?: Encoding;
};

export async function readProductFile(
  { bytes, format, encoding }: ProductFile,
  { currency, unit = null }: { currency: CurrencyCode; unit?: AmountUnit | null },
  { columns: chosen, saved = [] }: { columns?: ProductColumn[]; saved?: SavedColumns } = {},
): Promise<ProductPreview> {
  const source: SourceItem[] = [];
  if (format === 'xlsx') source.push(...(await readExcel(bytes)));
  else
    for await (const item of readCsv([bytes], { encoding }))
      if (item.kind !== 'start') source.push(item);
  const stopped = source.find((item) => item.kind === 'stopped');
  if (stopped) throw new AppError(`import.${stopped.reason}`);
  const table = understandTable(source.slice(0, SAMPLE_ROWS), productField);
  if (!table.width) throw new AppError('import.file_empty');
  const columns = chosen ?? suggest(table, saved);
  for (const field of PRODUCT_FIELDS)
    if (
      columns.filter((one) => one.field === field).length > (field === 'option' ? MAX_OPTIONS : 1)
    )
      throw new AppError('import.mapping');
  if (
    new Set(columns.map(({ column }) => column)).size !== columns.length ||
    columns.some(({ column }) => column < 0 || column >= table.width)
  )
    throw new AppError('import.mapping');
  const titleOf = new Map(table.columns.map((one) => [one.column, one]));
  const named = columns
    .map((one) => ({ ...one, header: titleOf.get(one.column)?.header ?? '' }))
    .sort((a, b) => a.column - b.column);
  // Nobody can choose between values of something without a name.
  if (named.some(({ field, header }) => field === 'option' && !header))
    throw new AppError('import.mapping');
  const lines: ProductLine[] = [];
  let skipped = 0;
  for (const item of source) {
    if (item.kind === 'stopped' || item.row < table.firstDataRow) continue;
    if (item.kind === 'refused') {
      const { row, column, reason, cells } = item;
      lines.push({ row, data: null, problems: [{ row, column, reason }], original: cells });
      continue;
    }
    const found = dataRow(table, item);
    if (!found) continue;
    if (found.kind === 'skipped') skipped++;
    else lines.push(readRow(found.source, named, { currency, unit }));
    if (lines.length > MAX_ROWS) throw new AppError('import.too_many_rows');
  }
  checkRows(lines);
  return {
    headers: Array.from({ length: table.width }, (_, i) => titleOf.get(i)?.header ?? ''),
    columns,
    saved: named.flatMap(({ column, field }) => {
      const key = titleOf.get(column)?.key.slice(0, 200);
      return key ? [{ key, field }] : [];
    }),
    asksUnit: lines.some(({ problems }) =>
      problems.some(({ reason }) => reason === 'amount_unit_unknown'),
    ),
    lines,
    skipped,
  };
}
