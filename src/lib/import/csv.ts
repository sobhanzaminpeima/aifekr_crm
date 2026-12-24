import { decodeText, type Encoding } from './decode';
import type { Reason, RefusedRow, Source, SourceRow, Stopped } from './types';

export type Delimiter = ',' | ';' | '\t';
export type CsvLimits = {
  bytes: number;
  /** Also counts rows that are refused. */
  rows: number;
  columns: number;
  /** Letters in one cell. Excel itself allows 32,767. */
  field: number;
};
export const CSV_LIMITS: CsvLimits = {
  bytes: 50 * 1024 * 1024,
  rows: 100_000,
  columns: 200,
  field: 32_767,
};
export type CsvOptions = {
  encoding?: Encoding;
  delimiter?: Delimiter;
  limits?: Partial<CsvLimits>;
};
/** Comes before the first row. `encoding` is utf-8 when the first 64 KB are plain ASCII. */
export type CsvStart = { kind: 'start'; encoding: Encoding; delimiter: Delimiter };
export type CsvItem = CsvStart | SourceRow | RefusedRow | Stopped;

/** When two fit equally, the one that is rarer inside a text is right. */
const DELIMITERS: readonly Delimiter[] = ['\t', ';', ','];
const STEP = 65_536;

type RowRead =
  | { state: 'row'; cells: string[]; next: number; lines: number; stray: number }
  | { state: 'more' }
  | { state: 'bad'; reason: Reason; column: number; seen: number };

const isBreak = (code: number) => code === 10 || code === 13;

/** Where the next line starts, or -1 when the end of this one is not here yet. */
function nextLine(text: string, from: number, last: boolean): number {
  for (let at = from; at < text.length; at++) {
    const code = text.charCodeAt(at);
    if (code === 10) return at + 1;
    if (code === 13) {
      if (at + 1 === text.length && !last) return -1;
      return text.charCodeAt(at + 1) === 10 ? at + 2 : at + 1;
    }
  }
  return last ? text.length : -1;
}

/** Reads one row that starts at `from`. `last`: no more text will come. */
function readRow(
  text: string,
  from: number,
  last: boolean,
  delimiter: Delimiter,
  limits: Pick<CsvLimits, 'columns' | 'field'>,
): RowRead {
  const split = delimiter.charCodeAt(0);
  const cells: string[] = [];
  let at = from;
  let lines = 1;
  let stray = -1;
  const bad = (reason: Reason, seen = at): RowRead => ({
    state: 'bad',
    reason,
    column: cells.length,
    seen,
  });

  for (;;) {
    if (cells.length >= limits.columns) return bad('too_many_columns');
    let value = '';
    if (text.charCodeAt(at) === 34) {
      at += 1;
      for (;;) {
        const quote = text.indexOf('"', at);
        const end = quote < 0 ? text.length : quote;
        value += text.slice(at, end);
        if (value.length > limits.field) {
          return bad(/[\r\n]/.test(value) ? 'quote_open' : 'field_too_long', end);
        }
        at = end;
        if (quote < 0) return last ? bad('quote_open', text.length) : { state: 'more' };
        if (quote + 1 === text.length && !last) return { state: 'more' };
        at = quote + 1;
        if (text.charCodeAt(at) !== 34) break;
        value += '"';
        at += 1;
      }
      lines += value.match(/\r\n|\r|\n/g)?.length ?? 0;
      // Some programs put spaces between the quote and the comma.
      while (text.charCodeAt(at) === 32) at += 1;
      if (at < text.length && text.charCodeAt(at) !== split && !isBreak(text.charCodeAt(at))) {
        // After a line break this is the quote of another row, and ours was never closed.
        return bad(/[\r\n]/.test(value) ? 'quote_open' : 'quote_text_after');
      }
    } else {
      const start = at;
      let code = text.charCodeAt(at);
      while (at < text.length && code !== split && !isBreak(code)) {
        if (code === 34 && stray < 0) stray = cells.length;
        code = text.charCodeAt(++at);
      }
      if (at - start > limits.field) return bad('field_too_long');
      value = text.slice(start, at);
    }
    if (at >= text.length && !last) return { state: 'more' };
    cells.push(value);
    if (at < text.length && text.charCodeAt(at) === split) {
      at += 1;
      continue;
    }
    const next = nextLine(text, at, last);
    return next < 0 ? { state: 'more' } : { state: 'row', cells, next, lines, stray };
  }
}

/** The sign that cuts most of the first rows into the same number of cells. */
export function detectDelimiter(sample: string, whole = true): Delimiter {
  let best: Delimiter = ',';
  let bestScore = 0;
  for (const delimiter of DELIMITERS) {
    const widths = new Map<number, number>();
    let at = 0;
    for (let count = 0; count < 50 && at < sample.length; count++) {
      const read = readRow(sample, at, whole, delimiter, CSV_LIMITS);
      if (read.state === 'more') break;
      if (read.state === 'row') {
        const width = read.cells.length;
        if (width > 1) widths.set(width, (widths.get(width) ?? 0) + 1);
        at = read.next;
      } else {
        at = nextLine(sample, at, true);
      }
    }
    for (const [width, rows] of widths) {
      const score = rows * 1000 + width;
      if (score > bestScore) [best, bestScore] = [delimiter, score];
    }
  }
  return best;
}

const empty = (cells: readonly string[]) => cells.every((cell) => cell.trim() === '');

/**
 * Reads a CSV file piece by piece; only the current row is in memory. Each item is a row, a refused
 * row with its reason, or `stopped`. When a quote is never closed, only the line where it opens is
 * refused, and reading goes on with the next line. Reading again costs little: a line that leaves a
 * quote open has an odd number of quotes, so the next such line always ends the search.
 */
export async function* readCsv(
  source: Source<Uint8Array>,
  options: CsvOptions = {},
): AsyncGenerator<CsvItem> {
  const limits = { ...CSV_LIMITS, ...options.limits };
  let encoding: Encoding = 'utf-8';
  let delimiter = options.delimiter;
  let started = false;
  let text = '';
  let at = 0;
  let row = 0;
  let width = 0;
  /** Up to here the text was inside a quote that failed: a loose quote there is part of the damage. */
  let doubtful = 0;
  /** The rest of a line that is too long is thrown away while it arrives. */
  let skipping = false;
  let stopped = false;

  function* rows(last: boolean): Generator<CsvItem> {
    if (!started) {
      if (text.length < STEP && !last) return;
      const named = /^sep=([,;\t])(?:\r\n|\r|\n)/i.exec(text);
      if (named) {
        delimiter ??= named[1] as Delimiter;
        at = named[0].length;
        row = 1;
      }
      delimiter ??= detectDelimiter(text.slice(0, STEP), last && text.length <= STEP);
      started = true;
      yield { kind: 'start', encoding, delimiter };
    }
    while (at < text.length) {
      if (skipping) {
        const next = nextLine(text, at, last);
        if (next < 0) {
          // Keep a last CR: its LF may come with the next piece.
          at = text.endsWith('\r') ? text.length - 1 : text.length;
          break;
        }
        at = next;
        skipping = false;
        continue;
      }
      const read = readRow(text, at, last, delimiter!, limits);
      if (read.state === 'more') break;
      if (row >= limits.rows) {
        yield { kind: 'stopped', row, reason: 'too_many_rows' };
        stopped = true;
        return;
      }
      row += 1;

      let problem: { reason: Reason; column: number } | undefined;
      let seen = at;
      if (read.state === 'bad') {
        problem = read;
        seen = read.seen;
      } else if (read.lines > 1 && read.cells.length < width) {
        // The quote was closed by the quote of another row, and rows in between were swallowed.
        problem = { reason: 'quote_open', column: read.cells.length - 1 };
        seen = read.next;
      } else if (read.stray >= 0 && at < doubtful) {
        problem = { reason: 'quote_stray', column: read.stray };
      }
      if (!problem && read.state === 'row') {
        width = Math.max(width, read.cells.length);
        at = read.next;
        if (empty(read.cells)) continue;
        yield { kind: 'row', row, cells: read.cells };
        continue;
      }

      const next = nextLine(text, at, last);
      const line = text.slice(at, next < 0 ? text.length : next).replace(/[\r\n]+$/, '');
      yield {
        kind: 'refused',
        row,
        column: problem!.column,
        reason: problem!.reason,
        cells: line.slice(0, limits.field).split(delimiter!).slice(0, limits.columns),
      };
      doubtful = Math.max(doubtful, seen);
      if (next < 0) skipping = true;
      else at = next;
    }
    text = text.slice(at);
    doubtful = Math.max(0, doubtful - at);
    at = 0;
  }

  let pending = 0;
  for await (const item of decodeText(source, {
    encoding: options.encoding,
    maxBytes: limits.bytes,
  })) {
    if ('encoding' in item) {
      encoding = item.encoding;
      continue;
    }
    if ('stopped' in item) {
      for (const one of rows(true)) yield one;
      if (!stopped) yield { kind: 'stopped', row, reason: item.stopped };
      return;
    }
    text += item.text;
    pending += item.text.length;
    // An unfinished row is read again from its start, so not after every small piece.
    if (pending < STEP) continue;
    pending = 0;
    yield* rows(false);
    if (stopped) return;
  }
  yield* rows(true);
}
