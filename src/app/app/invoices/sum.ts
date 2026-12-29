import type { Locale } from '@/lib/i18n/locale';
import { formatAmount, parseMoney, type CurrencyCode } from '@/lib/money';
import { priceOrder, type OrderAmounts, type PricedLine } from '@/lib/shop/pricing';
import { localDigits, toLatinDigits } from '@/lib/text/digits';

// The lines of a form as texts, and their sum while somebody types. The server counts again with
// the same calculation, so the two never differ.

export const MAX_LINES = 100;
export type LineTexts = {
  title: string;
  variantId: string;
  unit: string;
  quantity: string;
  price: string;
  tax: string;
  /** The price holds the tax already. */
  inside: boolean;
};

/** 1250 hundredths are «۱۲٫۵». */
export const percentIn = (rate: number, locale: Locale): string =>
  rate === 0 ? '' : localDigits(String(rate / 100), locale);
export const textsOf = (
  lines: readonly {
    title: string;
    variantId?: string | null;
    unit: string | null;
    quantity: number;
    unitPrice: bigint;
    taxRate: number;
    taxIncluded: boolean;
  }[],
  currency: CurrencyCode,
  locale: Locale,
): LineTexts[] =>
  lines.map((one) => ({
    title: one.title,
    variantId: one.variantId ?? '',
    unit: one.unit ?? '',
    quantity: localDigits(String(one.quantity), locale),
    price: formatAmount({ amount: one.unitPrice, currency }, locale),
    tax: percentIn(one.taxRate, locale),
    inside: one.taxIncluded,
  }));

const hundredths = (text: string): number | null => {
  const plain = toLatinDigits(text).replace(/[%\u066a\s]/g, '');
  if (!plain) return 0;
  const parts = /^(\d{1,3})(?:[.\u066b/](\d{1,2}))?$/.exec(plain);
  if (!parts) return null;
  const value = Number(parts[1]) * 100 + Number((parts[2] ?? '').padEnd(2, '0'));
  return value <= 10_000 ? value : null;
};
type Costs = { kind: '' | 'percent' | 'amount'; value: string; shipping: string };
export type Sum = Pick<OrderAmounts, 'subtotal' | 'shipping' | 'total'> & {
  discount: bigint;
  taxAdded: bigint;
};
/** Null while something is not finished: no sum is better than a wrong one. */
export function sumOf(
  rows: readonly LineTexts[],
  { kind, value, shipping }: Costs,
  currency: CurrencyCode,
): Sum | null {
  const money = (text: string) => {
    const read = parseMoney(text, currency);
    return read.ok ? read.money.amount : null;
  };
  const lines: PricedLine[] = [];
  for (const row of rows) {
    if (!row.title.trim() && !row.price.trim()) continue;
    const count = toLatinDigits(row.quantity).replace(/[\u066c\u060c,\s]/g, '');
    const [unitPrice, taxRate] = [money(row.price), hundredths(row.tax)];
    if (!/^\d{1,6}$/.test(count) || Number(count) < 1 || unitPrice === null || taxRate === null)
      return null;
    lines.push({ quantity: Number(count), unitPrice, taxRate, taxIncluded: row.inside });
  }
  const off = kind === 'percent' ? hundredths(value) : kind === 'amount' ? money(value) : 0;
  const sent = shipping.trim() ? money(shipping) : 0n;
  if (!lines.length || off === null || sent === null) return null;
  try {
    const found = priceOrder(
      lines,
      kind && off ? { kind, value: BigInt(off) } : null,
      sent,
      currency,
    );
    return {
      subtotal: found.subtotal,
      discount: found.discountTotal,
      taxAdded: found.lines.reduce(
        (all, one, index) => (lines[index]!.taxIncluded ? all : all + one.tax),
        0n,
      ),
      shipping: found.shipping,
      total: found.total,
    };
  } catch {
    // A price that the calculation refuses. The server says which one when the form is sent.
    return null;
  }
}
