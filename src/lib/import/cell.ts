import { cleanLine } from '@/lib/text/normalize';
import type { Cell } from './types';
import { NOTHING, wordKey } from './words';

/** Programs write numbers as ="0912…" or '0912… so that Excel keeps the zero. */
const WRAPPED = /^="([^"]*)"$/;
const GUARD = /^'(?=[=+\-@\d\uff1d\uff0b\uff0d\uff20])/;

const MARKS =
  /([\p{M}\p{Cf}\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]{30})[\p{M}\p{Cf}\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]+/gu;

/**
 * At most 30 marks and invisible signs on one letter, the limit of Unicode for safe streams; no
 * language needs more. Sorting thousands of them on one letter would take the processor seconds.
 */
export const fewMarks = (text: string): string => text.replace(MARKS, '$1');

/** The text of a cell without what a spreadsheet put around it. */
export function cellText(cell: Cell | undefined): string {
  if (cell === null || cell === undefined) return '';
  if (typeof cell !== 'string') return String(cell);
  return fewMarks(cell.trim()).replace(WRAPPED, '$1').replace(GUARD, '');
}

/** What a spreadsheet writes when a formula fails, and "N/A". «Na» and «Nil» are names. */
const FAILED = /^(?:#?n\/a|#(?:ref|value|name|div\/0|num|null)[!?])$/i;

/** The same in one clean line. «-», «ندارد» and "N/A" are an empty cell. */
export function cellLine(cell: Cell | undefined): string {
  const line = cleanLine(cellText(cell));
  if (!line || line.length > 20) return line;
  if (FAILED.test(line)) return '';
  const key = wordKey(line);
  if (key) return NOTHING.has(key) ? '' : line;
  return /^[-\u2010-\u2015_.*/\\]+$/.test(line) ? '' : line;
}
