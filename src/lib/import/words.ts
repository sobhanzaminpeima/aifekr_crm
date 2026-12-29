import { searchText } from '@/lib/text/normalize';
import list from './header-words.json' with { type: 'json' };
import { FIELDS, type Field } from './types';

// The words of other people's files. They are recognised, never shown, so they are not messages.

/** «شماره‌ موبایل:» and «شماره موبايل» are the same word. */
export const wordKey = (text: string): string =>
  searchText(text).replace(/[^\p{L}\p{N}$€£₺]+/gu, '');

const keys = (words: readonly string[]): ReadonlySet<string> => new Set(words.map(wordKey));

export const TOMAN = keys(list.toman);
export const RIAL = keys(list.rial);
export const OTHER_CURRENCY = keys(list.otherCurrency);
export const TOTAL = keys(list.total);
export const NOTHING = keys(list.nothing);
export const EXTENSION = keys(list.extension);
export const OR = keys(list.or);
export const SCALES: ReadonlyMap<string, number> = new Map(
  Object.entries(list.scales).map(([word, zeros]) => [wordKey(word), zeros]),
);

const NOT_THESE = keys(list.notThese);
const WHOLE = new Map<string, Field>();
const PARTS: [part: string, field: Field][] = [];
for (const field of FIELDS) {
  for (const word of keys(list.fields[field].whole)) WHOLE.set(word, field);
  for (const word of keys(list.fields[field].part)) PARTS.push([word, field]);
}
PARTS.sort(([a], [b]) => b.length - a.length);

/** The text of a header without «(تومان)» and without the number of «موبایل ۲». */
export function headerKey(header: string): string {
  // Only up to the last closing bracket, so that every opening one finds its end at once.
  const end = Math.max(...[')', ']', '}'].map((sign) => header.lastIndexOf(sign))) + 1;
  const open = header.slice(0, end).replace(/[([{][^)\]}]*[)\]}]/g, ' ') + header.slice(end);
  return wordKey(open).replace(/(?<!\d)\d+$/, '') || wordKey(header);
}

/** `something_else` is a word that we know but do not import, such as a national number. */
export function fieldOfHeader(
  header: string,
): { field: Field; exact: boolean } | 'something_else' | null {
  const key = headerKey(header);
  if (!key || key.length > 60) return null;
  const whole = WHOLE.get(key);
  if (whole) return { field: whole, exact: true };
  for (const word of NOT_THESE) if (key === word) return 'something_else';
  const part = PARTS.find(([word]) => key.includes(word));
  if (part) return { field: part[1], exact: false };
  return null;
}

/** The unit that a header names: «مبلغ (ریال)», "Amount IRT". */
export function unitOfHeader(header: string): 'toman' | 'rial' | null {
  const words = searchText(header).split(/[^\p{L}]+/u);
  const toman = words.some((word) => TOMAN.has(word));
  const rial = words.some((word) => RIAL.has(word));
  return toman === rial ? null : toman ? 'toman' : 'rial';
}
