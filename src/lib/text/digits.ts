import type { Locale } from '@/lib/i18n/locale';

const PERSIAN_ZERO = 0x06f0;
const ARABIC_ZERO = 0x0660;

/** Persian (U+06F0) and Arabic (U+0660) digits become 0 to 9. Everything else stays. */
export const toLatinDigits = (text: string): string =>
  text.replace(/[\u06f0-\u06f9\u0660-\u0669]/g, (digit) => {
    const code = digit.charCodeAt(0);
    return String(code - (code >= PERSIAN_ZERO ? PERSIAN_ZERO : ARABIC_ZERO));
  });

export const toPersianDigits = (text: string): string =>
  toLatinDigits(text).replace(/[0-9]/g, (digit) =>
    String.fromCharCode(PERSIAN_ZERO + Number(digit)),
  );

/** Digits as people of this language read them, without separators: years, counters, times. */
export const localDigits = (value: string | number | bigint, locale: Locale): string =>
  locale === 'fa' ? toPersianDigits(String(value)) : toLatinDigits(String(value));

const formats = new Map<Locale, Intl.NumberFormat>();

/** A quantity with separators: ۱٬۲۳۴ or 1,234. Not for money, see src/lib/money. */
export function formatNumber(value: number | bigint, locale: Locale): string {
  let format = formats.get(locale);
  if (!format) formats.set(locale, (format = new Intl.NumberFormat(locale)));
  return format.format(value);
}
