import { z } from 'zod';
import { parseMoney, type CurrencyCode, type Money } from '@/lib/money';
import { parsePhone, type PhoneKind } from '@/lib/phone';
import { toLatinDigits } from '@/lib/text/digits';
import { cleanLine, cleanText, searchText } from '@/lib/text/normalize';
import type { CountryCode } from 'libphonenumber-js/max';
import type { AmountUnit, Reason } from './types';
import { EXTENSION, NOTHING, OR, OTHER_CURRENCY, RIAL, SCALES, TOMAN, wordKey } from './words';

/**
 * What one cell may have. Longer ones are refused before any pattern looks at them, so that a small
 * file cannot keep the processor busy. `values` counts good values and reasons together.
 */
export const CELL_LIMITS = { phones: 500, emails: 5_000, amount: 200, values: 20 };

type Refused = { ok: false; reason: Reason };
const refuse = (reason: Reason): Refused => ({ ok: false, reason });

/** Latin digits, plain signs: the full-width forms, the long dashes and the hard spaces are gone. */
const plain = (text: string) =>
  toLatinDigits(cleanLine(text).normalize('NFKC')).replace(/[\u2010-\u2015\u2212]/g, '-');

/** 9.12E+09: a spreadsheet threw digits away. Nobody can bring them back. */
const SCIENTIFIC = /^[+-]?\d+(?:[.,\u066b]\d+)?\s*e\s*\+?\d+$/i;

export type CleanPhone = { e164: string; kind: PhoneKind };
/** Good numbers, and one reason for each part that is not one. */
export type PhonesResult = { phones: CleanPhone[]; reasons: Reason[] };

/** Where two numbers can be cut, from the clear signs to the weak ones. */
const CUTS = [/\s+-\s+|\//, /\s+/];

function onePhone(text: string, country: CountryCode, cut = 0): CleanPhone[] | Refused {
  const result = parsePhone(text, country);
  if (result.ok) return [{ e164: result.e164, kind: result.kind }];
  const bad = refuse(result.reason === 'invalid' ? 'phone_invalid' : 'phone_not_a_number');
  const pattern = CUTS[cut];
  if (!pattern) return bad;
  const parts = text.split(pattern).filter(Boolean);
  if (parts.length < 2) return onePhone(text, country, cut + 1);
  // Only when every part is a number: otherwise the spaces belong to one wrong number.
  const all: CleanPhone[] = [];
  for (const part of parts) {
    const one = onePhone(part, country, cut + 1);
    if (!Array.isArray(one)) return onePhone(text, country, cut + 1);
    all.push(...one);
  }
  return all;
}

/** Reads all numbers of a cell: «۰۹۱۲… ، 021-… (منزل)». */
export function cleanPhones(input: string, country: CountryCode = 'IR'): PhonesResult {
  if (input.length > CELL_LIMITS.phones) return { phones: [], reasons: ['text_too_long'] };
  // 9,121,234,567 and 9121234567.0: a phone that was taken for a quantity.
  const text = plain(input.replace(/[\r\n]+/g, ';'))
    .replace(/^(\d{1,3})([,\u066c]\d{3}){3}$/, (all) => all.replace(/\D/g, ''))
    .replace(/^(\d{9,14})\.0+$/, '$1');
  const phones: CleanPhone[] = [];
  const reasons: Reason[] = [];
  if (SCIENTIFIC.test(text)) return { phones, reasons: ['phone_scientific'] };
  const isFull = () => phones.length + reasons.length >= CELL_LIMITS.values;
  for (const part of text.split(/[,;|\u060c\u061b\u066c]+/)) {
    if (isFull() && /\d/.test(part)) return { phones, reasons: [...reasons, 'too_many_values'] };
    if (SCIENTIFIC.test(part.trim())) {
      reasons.push('phone_scientific');
      continue;
    }
    // Words between the numbers: a label goes away, «یا» cuts, an extension is not a phone.
    const pieces = [''];
    let extension = Infinity;
    for (const token of part.match(/\p{L}[\p{L}\p{M}\u200c.']*|[^\p{L}]+/gu) ?? []) {
      if (!/^\p{L}/u.test(token)) pieces[pieces.length - 1] += token;
      else if (EXTENSION.has(wordKey(token))) extension = pieces.push('') - 1;
      else if (OR.has(wordKey(token)) || /\d/.test(pieces.at(-1)!)) pieces.push('');
    }
    if (pieces.slice(extension).some((piece) => /\d/.test(piece))) {
      reasons.push('phone_extension');
      continue;
    }
    const numbers = pieces
      .map((piece) =>
        piece
          .replace(/^[^\d+]+(?=[\d+(])|\(\s*\)|(?<![\s:.\-(/])[\s:.\-(/]+$|^[\s:.\-)/]+/g, '')
          .trim(),
      )
      .filter((piece) => /\d/.test(piece));
    if (numbers.length === 0) {
      if (part.trim() && !NOTHING.has(wordKey(part))) reasons.push('phone_not_a_number');
      continue;
    }
    for (const number of numbers) {
      const result = onePhone(number, country);
      if (!Array.isArray(result)) reasons.push(result.reason);
      else {
        for (const phone of result) {
          if (phones.some(({ e164 }) => e164 === phone.e164)) continue;
          if (isFull()) return { phones, reasons: [...reasons, 'too_many_values'] };
          phones.push(phone);
        }
      }
    }
  }
  return { phones, reasons };
}

const address = z.email().max(254);

/** Small letters, because people write one address in both ways. */
export function cleanEmails(input: string): { emails: string[]; reasons: Reason[] } {
  if (input.length > CELL_LIMITS.emails) return { emails: [], reasons: ['text_too_long'] };
  const emails: string[] = [];
  const reasons: Reason[] = [];
  const text = cleanText(input).normalize('NFKC');
  for (const part of text.split(/[,;|\u060c\u061b\n]+/)) {
    const one = part.trim();
    if (!one || NOTHING.has(wordKey(one))) continue;
    // Mail programs write: Name <a@b.com>
    const inside = /<([^<>]+)>\s*$/.exec(one)?.[1] ?? one;
    for (const word of inside.trim().split(/\s+(?=\S+@)/)) {
      if (emails.length + reasons.length >= CELL_LIMITS.values) {
        return { emails, reasons: [...reasons, 'too_many_values'] };
      }
      const found = address.safeParse(word.replace(/^mailto:/i, '').toLowerCase());
      if (!found.success) reasons.push('email_invalid');
      else if (!emails.includes(found.data)) emails.push(found.data);
    }
  }
  return { emails, reasons };
}

export type AmountRules = {
  currency: CurrencyCode;
  /** Only for IRR: what a number without a word means. null: nobody has said it. */
  unit: AmountUnit | null;
  allowNegative?: boolean;
};

const MONEY_REASON: Record<string, Reason> = {
  empty: 'amount_format',
  format: 'amount_format',
  negative: 'amount_negative',
  too_precise: 'amount_too_precise',
  too_large: 'amount_too_large',
};

/** «۱۲٬۵۰۰ تومان», «2.5 میلیون», "(3,000)", 1.250.000. The word in the cell wins over the rules. */
export function cleanAmount(
  input: string,
  { currency, unit: usual, allowNegative = false }: AmountRules,
): { ok: true; money: Money } | Refused {
  if (input.length > CELL_LIMITS.amount) return refuse('amount_format');
  let text = plain(input);
  if (SCIENTIFIC.test(text)) return refuse('amount_scientific');
  let unit: AmountUnit | null = usual;
  let zeros: number | undefined;
  for (const [word] of text.matchAll(/[\p{L}\p{M}\u200c]+|[$\u20ac\u00a3\u20ba]/gu)) {
    const key = wordKey(word);
    const scale = SCALES.get(key);
    if (TOMAN.has(key) && currency === 'IRR') unit = 'toman';
    else if (RIAL.has(key) && currency === 'IRR') unit = 'rial';
    else if (scale !== undefined && zeros === undefined) zeros = scale;
    else if (key === currency.toLowerCase() || (key === '$' && currency === 'USD')) continue;
    else if (OTHER_CURRENCY.has(key) || TOMAN.has(key) || RIAL.has(key)) {
      return refuse('amount_other_currency');
    } else return refuse('amount_format');
  }
  if (currency === 'IRR' && !unit) return refuse('amount_unit_unknown');

  // The words were behind or before the number, never inside it.
  text = text.replace(/[\p{L}\p{M}\u200c$\u20ac\u00a3\u20ba]+/gu, '\u0000').trim();
  text = text.replace(/^[\u0000\s]+|[\u0000\s]+$/g, '');
  if (text.includes('\u0000')) return refuse('amount_format');
  text = text.replace(/^\((.+)\)$/, '-$1').replace(/^(.*\d)-$/, '-$1');
  // Two groups or more after dots or slashes are thousands; one could also be a fraction.
  if (/^-?\d{1,3}(?:[./]\d{3}){2,}$/.test(text)) text = text.replace(/[./]/g, '');
  text = text.replace(/^(-?\d[\d,\u066c\u060c ]*)[.\u066b]0+$/, '$1');

  if (zeros !== undefined) {
    const parts = /^(-?)(\d{1,9})(?:[./\u066b](\d+))?$/.exec(text);
    if (!parts) return refuse('amount_format');
    const [, sign, whole, fraction = ''] = parts;
    if (fraction.length > zeros) return refuse('amount_too_precise');
    text = `${sign}${whole}${fraction.padEnd(zeros, '0')}`;
  }

  // Rials go through the same reader as if they were toman, and lose its extra zero again.
  const result = parseMoney(text, currency, { allowNegative });
  if (!result.ok) return refuse(MONEY_REASON[result.reason]!);
  if (unit !== 'rial' || currency !== 'IRR') return result;
  if (result.money.amount % 10n !== 0n) return refuse('amount_too_precise');
  return { ok: true, money: { currency, amount: result.money.amount / 10n } };
}

export const TAG_LIMITS = { tags: 20, letters: 40 };

/** Tags are cut at commas, «،», semicolons, lines and #. Two spellings of one tag are one. */
export function cleanTags(input: string): { tags: string[]; reasons: Reason[] } {
  const tags = new Map<string, string>();
  const reasons = new Set<Reason>();
  for (const part of cleanText(input).split(/[,;|#\u060c\u061b\n]+/)) {
    const tag = part.trim();
    const key = searchText(tag);
    if (!key || tags.has(key)) continue;
    if (tag.length > TAG_LIMITS.letters) reasons.add('text_too_long');
    else if (tags.size >= TAG_LIMITS.tags) reasons.add('too_many_values');
    else tags.set(key, tag);
  }
  return { tags: [...tags.values()], reasons: [...reasons] };
}

export const TEXT_LIMITS = { name: 120, line: 200, note: 10_000 };

/** U+FFFD and ????: the letters were lost before the file came to us. */
export const isDamaged = (text: string): boolean =>
  text.includes('\ufffd') || (/\?{3,}/.test(text) && !/\p{L}/u.test(text));

export function cleanName(input: string): { ok: true; text: string } | Refused {
  const text = cleanLine(input);
  if (isDamaged(text)) return refuse('bad_characters');
  if (!/\p{L}/u.test(text)) return refuse('name_without_letters');
  return text.length > TEXT_LIMITS.name ? refuse('text_too_long') : { ok: true, text };
}
