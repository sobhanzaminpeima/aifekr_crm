import type { UiTranslate } from '@/lib/i18n/translate';
import type { Locale } from '@/lib/i18n/locale';
import { shownDecimals, type CurrencyCode } from './currency';
import type { Money } from './money';

/** The exact decimal text: 125 rials → "12.5" (toman), 1250 cents → "12.50". */
export function toDecimalText({ amount, currency }: Money): string {
  const decimals = shownDecimals(currency);
  const digits = (amount < 0n ? -amount : amount).toString().padStart(decimals + 1, '0');
  const point = digits.length - decimals;
  const fraction = digits.slice(point);
  // Whole toman are shown without ".0"; other currencies always show all their digits.
  const tail = fraction && !(currency === 'IRR' && fraction === '0') ? `.${fraction}` : '';
  return `${amount < 0n ? '-' : ''}${digits.slice(0, point)}${tail}`;
}

const formats = new Map<string, Intl.NumberFormat>();

function formatOf(locale: Locale, currency: CurrencyCode): Intl.NumberFormat {
  const key = `${locale}-${currency}`;
  let format = formats.get(key);
  if (!format) {
    const options: Intl.NumberFormatOptions =
      currency === 'IRR'
        ? { maximumFractionDigits: 1 }
        : { style: 'currency', currency, currencyDisplay: 'code' };
    formats.set(key, (format = new Intl.NumberFormat(locale, options)));
  }
  return format;
}

/** Only the number, as it stands in a field: ۱۲٬۵۰۰. parseMoney() reads it back exactly. */
export function formatAmount(value: Money, locale: Locale): string {
  const decimals = value.currency === 'IRR' ? 0 : shownDecimals(value.currency);
  const text = toDecimalText(value) as Intl.StringNumericLiteral;
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: shownDecimals(value.currency),
  }).format(text);
}

/** For people: ۱۲٬۵۰۰ تومان, USD 12.50. Intl reads the text exactly, also beyond 2^53. */
export function formatMoney(value: Money, t: UiTranslate): string {
  const text = toDecimalText(value) as Intl.StringNumericLiteral;
  const amount = formatOf(t.locale, value.currency).format(text);
  return value.currency === 'IRR' ? t('ui.money.toman', { amount }) : amount;
}
