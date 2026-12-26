import { toLatinDigits } from '@/lib/text/digits';
import { cellLine, cellText } from './cell';
import { CSV_LIMITS } from './csv';
import type { Cell, SourceItem, SourceRow, Problem } from './types';
import { fieldOfHeader, headerKey, TOTAL, wordKey } from './words';

/** A range of merged cells; all four count from 0 and are included. */
export type Merge = { top: number; left: number; bottom: number; right: number };
/** One sheet as any reader can give it. */
export type Grid = { rows: readonly (readonly Cell[])[]; merges?: readonly Merge[] };

/** Real merged ranges never overlap, so more at once, or further right, only cost time. */
const MERGES = CSV_LIMITS.columns;

/**
 * The rows of a sheet with merged ranges filled, for the same functions that read CSV. Cells filled
 * from a row above are marked as copied: one amount over three rows is not three amounts.
 */
export function* gridRows({ rows, merges = [] }: Grid): Generator<SourceRow> {
  const open = [...merges].sort((a, b) => a.top - b.top);
  let next = 0;
  let active: { merge: Merge; value: Cell }[] = [];
  for (const [index, given] of rows.entries()) {
    active = active.filter(({ merge }) => merge.bottom >= index);
    for (; next < open.length && open[next]!.top <= index; next++) {
      const merge = open[next]!;
      if (merge.top === index && merge.left < MERGES && active.length < MERGES)
        active.push({ merge, value: given[merge.left] ?? null });
    }
    if (active.length === 0) {
      yield { kind: 'row', row: index + 1, cells: given };
      continue;
    }
    const cells = [...given];
    const copied = new Set<number>();
    for (const { merge, value } of active) {
      // A range can be as wide as the whole sheet; nobody needs more than the row has.
      const right = Math.min(merge.right, Math.max(given.length - 1, merge.left));
      for (let column = merge.left; column <= right; column++) {
        cells[column] = value;
        if (index > merge.top) copied.add(column);
      }
    }
    for (let column = 0; column < cells.length; column++) cells[column] ??= null;
    yield { kind: 'row', row: index + 1, cells, copied };
  }
}

export type TableColumn = {
  column: number;
  /** As it stands in the file; empty when there is none. */
  header: string;
  key: string;
  /** Up to 200 values that are not empty, from the rows below the header. */
  sample: string[];
};
export type Table = {
  /** Row number of the header, or null when the file has none. */
  headerRow: number | null;
  /** Title rows and everything else above it is not data. */
  firstDataRow: number;
  /** Columns with a header or a value; empty ones are left out. */
  columns: TableColumn[];
  width: number;
};

const HEADER_SEARCH = 30;
/** How many rows `understandTable` needs. */
export const SAMPLE_ROWS = 200;

const isValue = (text: string) => /[\d\u06f0-\u06f9\u0660-\u0669]{3}|@/.test(text);
const linesOf = (row: SourceRow) => row.cells.map(cellLine);

/** Is this the title of a column? Each kind of file has its own words. */
type Known = (header: string) => unknown;

function findHeader(rows: readonly { row: number; lines: string[] }[], fieldOf: Known): number {
  const search = rows.slice(0, HEADER_SEARCH);
  const filled = ({ lines }: { lines: string[] }) => lines.filter(Boolean);
  let best = -1;
  let most = 0;
  search.forEach((one, index) => {
    const texts = filled(one);
    // A title over all columns is one text many times.
    const known = new Set(
      texts.filter((text) => !isValue(text) && fieldOf(text) !== null).map(headerKey),
    ).size;
    // One known word can be a name or a title, unless it is all that the table has.
    const enough = known >= 2 || (known === 1 && (texts.length === 1 || known * 2 >= texts.length));
    const width = new Set(texts).size;
    if (enough && known > most && (width > 1 || widthOf(rows, index) <= 1)) {
      best = index;
      most = known;
    }
  });
  if (best >= 0) return best;

  // No word that we know: the first row of different texts, above rows that do have values.
  const usual = widthOf(rows, -1);
  return search.findIndex((one, index) => {
    const texts = filled(one);
    if (texts.length < 2 || texts.length < usual * 0.8) return false;
    if (new Set(texts).size < texts.length || texts.some(isValue)) return false;
    const below = rows.slice(index + 1, index + 21);
    return (
      below.length > 0 && below.every(({ lines }) => !lines.some(Boolean) || lines.some(isValue))
    );
  });
}

/** The middle number of filled cells in the rows after `index`. */
function widthOf(rows: readonly { lines: string[] }[], index: number): number {
  const widths = rows
    .slice(index + 1)
    .map(({ lines }) => lines.filter(Boolean).length)
    .filter(Boolean)
    .sort((a, b) => a - b);
  return widths[Math.floor(widths.length / 2)] ?? 0;
}

/** Finds the header under title rows, and the columns. Give it the first SAMPLE_ROWS rows. */
export function understandTable(
  sample: Iterable<SourceItem>,
  fieldOf: Known = fieldOfHeader,
): Table {
  const rows: { row: number; lines: string[] }[] = [];
  for (const item of sample) {
    if (item.kind !== 'row') continue;
    const lines = linesOf(item);
    if (lines.some(Boolean)) rows.push({ row: item.row, lines });
    if (rows.length >= SAMPLE_ROWS) break;
  }
  const at = findHeader(rows, fieldOf);
  const header = rows[at];
  // Without a header, titles on top still have to go: they fill one cell where the others fill many.
  const usual = widthOf(rows, -1);
  const start = header
    ? at + 1
    : Math.max(
        0,
        rows.findIndex(({ lines }) => (usual < 3 ? true : new Set(lines.filter(Boolean)).size > 1)),
      );
  const data = rows.slice(start);
  let width = header?.lines.length ?? 0;
  // A column without a header counts when many rows use it. A few such cells are rows that moved.
  for (const [column, count] of filledColumns(data)) {
    if (!header || count * 2 >= data.length) width = Math.max(width, column + 1);
  }
  const columns: TableColumn[] = [];
  for (let column = 0; column < width; column++) {
    const text = header?.lines[column] ?? '';
    const values = data.map(({ lines }) => lines[column] ?? '').filter(Boolean);
    if (text || values.length) {
      columns.push({ column, header: text, key: headerKey(text), sample: values });
    }
  }
  return {
    headerRow: header?.row ?? null,
    firstDataRow: header ? header.row + 1 : (data[0]?.row ?? 1),
    columns,
    width,
  };
}

/** How many rows have a value in each column. */
function filledColumns(rows: readonly { lines: string[] }[]): Map<number, number> {
  const counts = new Map<number, number>();
  for (const { lines } of rows) {
    lines.forEach((line, column) => {
      if (line) counts.set(column, (counts.get(column) ?? 0) + 1);
    });
  }
  return counts;
}

export type DataItem =
  | { kind: 'data'; source: SourceRow }
  /** A total, or the header printed again on each page. */
  | { kind: 'skipped'; source: SourceRow; problem: Problem };

/** Decides what a row under the header is; null for a title, the header or an empty row. */
export function dataRow(table: Table, source: SourceRow): DataItem | null {
  if (source.row < table.firstDataRow) return null;
  const lines = linesOf(source);
  const first = lines.find(Boolean);
  if (!first) {
    // «ندارد» and «-» in every cell is not an empty row: the person hears that it was left out.
    const written = source.cells.some((cell) => cellText(cell).trim() !== '');
    return written ? { kind: 'data', source } : null;
  }
  const skipped = (reason: 'total_row' | 'repeated_header'): DataItem => ({
    kind: 'skipped',
    source,
    problem: { row: source.row, column: null, reason },
  });
  if (
    table.headerRow !== null &&
    table.columns.length > 1 &&
    table.columns.every(({ column, header }) => (lines[column] ?? '') === header)
  ) {
    return skipped('repeated_header');
  }
  // A person can be called anything, so a row with a phone or an address is never a total.
  const contact = lines.some((line) => /@|^(?:\+|0)[\d\s-]{9,}$/.test(toLatinDigits(line)));
  if (TOTAL.has(wordKey(first)) && !contact) return skipped('total_row');
  return { kind: 'data', source };
}
