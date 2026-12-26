import { z } from 'zod';
import { AppError } from '@/lib/errors';
import { CURRENCIES, type CurrencyCode } from './currency';

/** A whole number of the smallest unit (rial, cent, fils) with its currency. Never a float. */
export type Money = { readonly amount: bigint; readonly currency: CurrencyCode };

/** The limit of a bigint column in PostgreSQL. */
export const MAX_AMOUNT = 2n ** 63n - 1n;

export function money(amount: bigint, currency: CurrencyCode): Money {
  if (typeof amount !== 'bigint') throw new AppError('money.not_a_whole_number');
  if (amount > MAX_AMOUNT || amount < -MAX_AMOUNT) throw new AppError('money.too_large');
  return { amount, currency };
}

function sameCurrency(a: Money, b: Money) {
  if (a.currency !== b.currency) throw new AppError('money.mixed_currencies');
}

export function add(a: Money, b: Money): Money {
  sameCurrency(a, b);
  return money(a.amount + b.amount, a.currency);
}

export function subtract(a: Money, b: Money): Money {
  sameCurrency(a, b);
  return money(a.amount - b.amount, a.currency);
}

/** Negative, zero or positive, for sorting. */
export function compare(a: Money, b: Money): -1 | 0 | 1 {
  sameCurrency(a, b);
  return a.amount < b.amount ? -1 : a.amount > b.amount ? 1 : 0;
}

/** The sum of a list. The currency is given, so that an empty list has a sum too. */
export const sum = (items: readonly Money[], currency: CurrencyCode): Money =>
  items.reduce(add, money(0n, currency));

/** Divides and rounds to the nearest whole number; exactly half goes away from zero. */
function divideRounded(numerator: bigint, denominator: bigint): bigint {
  const size = numerator < 0n ? -numerator : numerator;
  const rounded = (2n * size + denominator) / (2n * denominator);
  return numerator < 0n ? -rounded : rounded;
}

/**
 * A percentage, written as text so that no float is involved: percentOf(price, '9.5').
 * Rounded to the smallest unit; exactly half goes away from zero (2.5 → 3, −2.5 → −3).
 */
export function percentOf(value: Money, percent: string): Money {
  const match = /^(\d{1,6})(?:\.(\d{1,6}))?$/.exec(percent);
  if (!match) throw new AppError('money.bad_percent');
  const fraction = match[2] ?? '';
  const rate = BigInt(match[1]! + fraction);
  return money(
    divideRounded(value.amount * rate, 100n * 10n ** BigInt(fraction.length)),
    value.currency,
  );
}

/**
 * Splits an amount by weights; the parts always sum to the whole. Each part first gets its share
 * rounded toward zero. The units that are left go, one each, to the parts that lost the largest
 * fraction; between equals the earlier part comes first.
 * split(100 rials, [1n, 1n, 1n]) → 34, 33, 33.
 */
export function split(value: Money, weights: readonly bigint[]): Money[] {
  const total = weights.reduce((result, weight) => result + weight, 0n);
  if (total <= 0n || weights.some((weight) => weight < 0n)) throw new AppError('money.bad_weights');

  const sign = value.amount < 0n ? -1n : 1n;
  const size = value.amount * sign;
  const parts = weights.map((weight, index) => ({
    index,
    share: (size * weight) / total,
    lost: (size * weight) % total,
  }));
  let left = size - parts.reduce((result, part) => result + part.share, 0n);
  const byLoss = [...parts].sort((a, b) =>
    a.lost === b.lost ? a.index - b.index : a.lost > b.lost ? -1 : 1,
  );
  for (const part of byLoss) {
    if (left === 0n) break;
    part.share += 1n;
    left -= 1n;
  }
  return parts.map((part) => money(part.share * sign, value.currency));
}

/** For the interface of a bank that wants a number. Never a rounded one: it throws instead. */
export function toExactNumber({ amount }: Pick<Money, 'amount'>): number {
  const value = Number(amount);
  if (!Number.isSafeInteger(value)) throw new RangeError('The amount is too large for a number.');
  return value;
}

/** JSON has no whole numbers of this size, so the amount travels as text. */
export type MoneyJson = { amount: string; currency: CurrencyCode };

export const toJson = ({ amount, currency }: Money): MoneyJson => ({
  amount: amount.toString(),
  currency,
});

/** Zod schema for a Money that comes from outside. It refuses a JSON number. */
export const moneySchema = z
  .object({
    amount: z.string().regex(/^-?(0|[1-9]\d{0,18})$/),
    currency: z.enum(Object.keys(CURRENCIES) as [CurrencyCode, ...CurrencyCode[]]),
  })
  .transform(({ amount, currency }, context) => {
    const value = BigInt(amount);
    if (value <= MAX_AMOUNT && value >= -MAX_AMOUNT) return money(value, currency);
    context.addIssue({ code: 'custom', message: 'too large' });
    return z.NEVER;
  });
