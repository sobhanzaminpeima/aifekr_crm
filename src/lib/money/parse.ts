import { toLatinDigits } from '@/lib/text/digits';
import { cleanLine } from '@/lib/text/normalize';
import { shownDecimals, type CurrencyCode } from './currency';
import { MAX_AMOUNT, money, type Money } from './money';

export type MoneyResult =
  | { ok: true; money: Money }
  | { ok: false; reason: 'empty' | 'format' | 'negative' | 'too_precise' | 'too_large' };

/**
 * Reads a typed amount, in the unit people see: toman for IRR, dollars for USD.
 *
 * - Digits may be Persian, Arabic or Latin. Thousands: ٬ , ، or a space, always in groups of three.
 *   So "1,5" is refused and never read as 15.
 * - Decimal sign: ٫ . or /
 * - Toman may have one decimal digit, because one toman is ten rials: ۱۲٫۵ is 125 rials, so half a
 *   toman is 5 rials. Nothing is rounded: more digits than the currency has are refused.
 */
export function parseMoney(
  input: string,
  currency: CurrencyCode,
  { allowNegative = false } = {},
): MoneyResult {
  const text = toLatinDigits(cleanLine(input))
    .replace(/^\u2212/, '-')
    .replace(/[\u066b/]/g, '.')
    .replace(/[\u066c\u060c ]/g, ',');
  if (!text) return { ok: false, reason: 'empty' };

  const match = /^(-?)(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d+))?$/.exec(text);
  if (!match) return { ok: false, reason: 'format' };
  const [, sign, whole, fraction = ''] = match;
  const decimals = shownDecimals(currency);
  if (fraction.length > decimals) return { ok: false, reason: 'too_precise' };

  const size = BigInt(whole!.replaceAll(',', '') + fraction.padEnd(decimals, '0'));
  if (sign && size > 0n && !allowNegative) return { ok: false, reason: 'negative' };
  if (size > MAX_AMOUNT) return { ok: false, reason: 'too_large' };
  return { ok: true, money: money(sign ? -size : size, currency) };
}
