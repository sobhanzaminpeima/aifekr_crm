import { parsePhoneNumberFromString } from 'libphonenumber-js/max';
import type { Cell, Problem, Source } from './types';

/** `{ phone }` is a number in E.164. A bigint is an amount that is already in the shown unit. */
export type OutCell = Cell | bigint | { phone: string };

const DANGER = '=+\\-@\\uff1d\\uff0b\\uff0d\\uff20';
/** At the start, also behind spaces, tabs, marks and quotes that nobody sees or a program removes. */
const AT_START = new RegExp(`^(?=[\\s\\p{Cf}\\p{Cc}"]*[\\t\\r\\n${DANGER}])`, 'u');
/** After a sign that starts a new cell when a program cuts the file at another sign than ours. */
const IS_DANGER = new RegExp(`[${DANGER}]`);
/** Whole runs, so that a long one is looked at once and not again from each of its signs. */
const BETWEEN = /[,;"\s\p{Cf}]+/gu;
/** Digits only: this can never be more than a number. */
const HARMLESS = /^(?:\+\d[\d ]{6,20}|-\d+(?:\.\d+)?)$/;

/**
 * The text of a cell that no spreadsheet runs as a formula: a ' comes before = + - @, tab, line
 * break and their full-width forms. Phones and negative numbers stay as they are.
 */
export function safeText(text: string): string {
  if (HARMLESS.test(text)) return text;
  return text
    .replace(BETWEEN, (run, at: number) =>
      IS_DANGER.test(text.charAt(at + run.length)) && /[,;\t\r\n]/.test(run) ? `${run}'` : run,
    )
    .replace(AT_START, "'");
}

/** +98 912 123 4567: with spaces it stays a text, while +989121234567 becomes 9.89E+11 in Excel. */
function phoneText(e164: string): string {
  if (!/^\+\d{7,15}$/.test(e164)) return safeText(e164);
  return (
    parsePhoneNumberFromString(e164)?.formatInternational() ??
    `${e164.slice(0, 3)} ${e164.slice(3)}`
  );
}

function cellOut(cell: OutCell | undefined): string {
  if (cell === null || cell === undefined) return '';
  if (typeof cell === 'object') return phoneText(cell.phone);
  if (typeof cell !== 'string') return String(cell);
  return safeText(cell.toWellFormed().replaceAll('\u0000', ''));
}

/** One line. Every cell is quoted, so that a comma or a line break never starts a new one. */
export const csvLine = (cells: readonly (OutCell | undefined)[]): string =>
  `${cells.map((cell) => `"${cellOut(cell).replaceAll('"', '""')}"`).join(',')}\r\n`;

/** UTF-8 with a mark at the start, without which Excel shows Persian as signs. */
export async function* writeCsv(
  header: readonly string[],
  rows: Source<readonly (OutCell | undefined)[]>,
): AsyncGenerator<Uint8Array> {
  const encoder = new TextEncoder();
  let text = `\ufeff${csvLine(header)}`;
  for await (const row of rows) {
    text += csvLine(row);
    if (text.length >= 65_536) {
      yield encoder.encode(text);
      text = '';
    }
  }
  if (text) yield encoder.encode(text);
}

/** A, B, … Z, AA: the name of a column in a spreadsheet. */
export function columnLetters(column: number): string {
  let name = '';
  for (let left = column + 1; left > 0; left = Math.floor((left - 1) / 26)) {
    name = String.fromCharCode(65 + ((left - 1) % 26)) + name;
  }
  return name;
}

/** Every import has its own reasons beside the common ones. */
type Wrong = Omit<Problem, 'reason'> & { reason: string };
/** The codes of a row: "C:phone_scientific; no_identity". */
export const problemCodes = (problems: readonly Wrong[]): string =>
  problems
    .map(({ column, reason }) => (column === null ? reason : `${columnLetters(column)}:${reason}`))
    .join('; ');

export type FailedRow<One extends Wrong = Problem> = {
  row: number;
  cells: readonly Cell[];
  problems: readonly One[];
};

/**
 * The file of refused rows: the columns of the original, so that it can be corrected and imported
 * again, then the row number and the reasons. `titles` and `describe` bring the words of the
 * language of the person.
 */
export async function* writeErrorFile<One extends Wrong = Problem>(
  header: readonly string[],
  rows: Source<FailedRow<One>>,
  titles: { row: string; reasons: string } = { row: 'row', reasons: 'reasons' },
  describe: (problems: readonly One[]) => string = problemCodes,
): AsyncGenerator<Uint8Array> {
  async function* lines() {
    for await (const { row, cells, problems } of rows) {
      // More cells than headers stay in the last column, so that the two new ones keep their place.
      const own: Cell[] = header.map((_, index) => cells[index] ?? null);
      if (header.length && cells.length > header.length) {
        own[header.length - 1] = cells.slice(header.length - 1).join(' | ');
      }
      yield [...own, row, describe(problems)];
    }
  }
  yield* writeCsv([...header, titles.row, titles.reasons], lines());
}
