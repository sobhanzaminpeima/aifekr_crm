import { parseMoney, type Money } from '@/lib/money';
import { toLatinDigits } from '@/lib/text/digits';

/** `count`: how many pieces are wanted, for example in an order. Never more than the stock. */
export type VariantCell = { stock: number; price: Money; count?: number };
export type VariantField = keyof VariantCell;
/** Row (colour) → column (size) → what is known. A missing cell is a variant that is not made. */
export type VariantCells = Readonly<
  Record<string, Readonly<Record<string, VariantCell | undefined>>>
>;
export type VariantChange = { row: string; column: string } & (
  { field: 'stock' | 'count'; value: number } | { field: 'price'; value: Money }
);

/** What people typed, by address. Only cells that were touched. */
export type Typed = Readonly<Record<string, string>>;
export const addressOf = (field: VariantField, row: string, column: string): string =>
  JSON.stringify([field, row, column]);

/** A number of pieces from 0 to 999,999, with any digits and thousands signs; null when wrong. */
export function readCount(text: string): number | null {
  const plain = toLatinDigits(text).trim();
  if (!/^(?:\d{1,6}|\d{1,3}[\u066c\u060c, ]\d{3})$/.test(plain)) return null;
  return Number(plain.replace(/\D/g, ''));
}

type Read = { ok: true; change: VariantChange } | { ok: false; reason: string };

function read(
  field: VariantField,
  row: string,
  column: string,
  text: string,
  old: VariantCell,
): Read {
  if (field !== 'price') {
    const value = readCount(text);
    if (value === null) return { ok: false, reason: 'count' };
    if (field === 'count' && value > old.stock) return { ok: false, reason: 'tooMany' };
    return { ok: true, change: { row, column, field, value } };
  }
  const result = parseMoney(text, old.price.currency);
  return result.ok
    ? { ok: true, change: { row, column, field, value: result.money } }
    : { ok: false, reason: result.reason };
}

/** What really changes, and which cells are wrong. Typing the old value again is no change. */
export function changesOf(cells: VariantCells, typed: Typed) {
  const changes: VariantChange[] = [];
  const wrong: { address: string; field: VariantField; reason: string }[] = [];
  for (const [address, text] of Object.entries(typed)) {
    const [field, row, column] = JSON.parse(address) as [VariantField, string, string];
    const cell = cells[row]?.[column];
    if (!cell) continue;
    const result = read(field, row, column, text, cell);
    if (!result.ok) wrong.push({ address, field, reason: result.reason });
    else {
      const { change } = result;
      const same =
        change.field === 'price'
          ? change.value.amount === cell.price.amount
          : change.value === (cell[change.field] ?? 0);
      if (!same) changes.push(change);
    }
  }
  return { changes, wrong };
}

/** Cells copied from Excel or another sheet: rows by line, columns by tab. */
export const readSheet = (text: string): string[][] =>
  text
    .replace(/\r\n?/g, '\n')
    .replace(/\n$/, '')
    .split('\n')
    .map((line) => line.split('\t').map((cell) => cell.trim()));
