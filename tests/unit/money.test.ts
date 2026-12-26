import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createTranslate, type UiKey } from '@/lib/i18n/translate';
import {
  add,
  compare,
  formatMoney,
  MAX_AMOUNT,
  money,
  moneySchema,
  parseMoney,
  percentOf,
  split,
  subtract,
  sum,
  toExactNumber,
  toJson,
  type CurrencyCode,
} from '@/lib/money';
import { messagesOf } from '@/messages';

const fa = createTranslate<UiKey>('fa', messagesOf.fa);
const en = createTranslate<UiKey>('en', messagesOf.en);
const rials = (amount: bigint) => money(amount, 'IRR');
/** Intl adds direction marks around signs; people do not see them. */
const show = (amount: bigint, currency: CurrencyCode, t = en) =>
  formatMoney(money(amount, currency), t)
    .replace(/[\u200e\u200f]/g, '')
    .replace(/\u00a0/g, ' ');

describe('calculating', () => {
  it('adds, subtracts, compares and sums, also beyond 2^53', () => {
    const big = 2n ** 53n;
    expect(add(rials(big), rials(1n))).toEqual(rials(9_007_199_254_740_993n));
    expect(subtract(rials(1n), rials(3n))).toEqual(rials(-2n));
    expect(compare(rials(big), rials(big + 1n))).toBe(-1);
    expect(compare(rials(0n), rials(0n))).toBe(0);
    expect(sum([rials(1n), rials(2n)], 'IRR')).toEqual(rials(3n));
    expect(sum([], 'USD')).toEqual(money(0n, 'USD'));
  });

  it('refuses mixed currencies, floats and amounts too large for the database', () => {
    const dollars = money(1n, 'USD');
    for (const work of [add, subtract, compare]) {
      expect(() => work(rials(1n), dollars)).toThrow('money.mixed_currencies');
    }
    expect(() => sum([dollars], 'IRR')).toThrow('money.mixed_currencies');
    // @ts-expect-error a number is not an amount
    expect(() => money(1.5, 'IRR')).toThrow('money.not_a_whole_number');
    expect(() => add(rials(MAX_AMOUNT), rials(1n))).toThrow('money.too_large');
  });

  it.each([
    [1000n, '9', 90n],
    [1000n, '9.5', 95n],
    [25n, '10', 3n], // 2.5, exactly half goes away from zero
    [-25n, '10', -3n],
    [24n, '10', 2n],
    [1n, '49.999999', 0n],
    [0n, '100', 0n],
    [200n, '150', 300n],
    [9_007_199_254_740_993n, '100', 9_007_199_254_740_993n],
  ])('%s: %s percent is %s', (amount, percent, result) =>
    expect(percentOf(rials(amount), percent)).toEqual(rials(result)),
  );

  it('refuses a percentage that is not plain decimal text', () => {
    for (const percent of ['', '-5', '1e3', '9,5', '۹', '1.1234567']) {
      expect(() => percentOf(rials(1n), percent)).toThrow('money.bad_percent');
    }
  });

  it.each([
    [100n, [1n, 1n, 1n], [34n, 33n, 33n]],
    [101n, [1n, 1n, 1n], [34n, 34n, 33n]],
    [-100n, [1n, 1n, 1n], [-34n, -33n, -33n]],
    [10n, [1n, 2n, 4n], [1n, 3n, 6n]], // 1.43, 2.86, 5.71: the largest fractions get the rest
    [5n, [0n, 1n], [0n, 5n]],
    [0n, [3n, 7n], [0n, 0n]],
    [2n, [1n, 1n, 1n], [1n, 1n, 0n]],
  ])('splits %s by %s into %s', (amount, weights, parts) =>
    expect(split(rials(amount), weights).map((part) => part.amount)).toEqual(parts),
  );

  it('the parts always sum to the whole', () => {
    for (let round = 1n; round < 2000n; round++) {
      const whole = rials(((round * 7_919_999_999_983n) % (MAX_AMOUNT / 3n)) - 10n ** 17n);
      const weights = [round % 7n, (round * 13n) % 101n, 1n, round];
      expect(sum(split(whole, weights), 'IRR')).toEqual(whole);
    }
  });

  it('refuses weights without a meaning', () => {
    for (const weights of [[], [0n, 0n], [2n, -1n]]) {
      expect(() => split(rials(10n), weights)).toThrow('money.bad_weights');
    }
  });
});

describe('showing', () => {
  it('shows rials in toman', () => {
    expect(show(125_000n, 'IRR', fa)).toBe('۱۲٬۵۰۰ تومان');
    expect(show(125n, 'IRR', fa)).toBe('۱۲٫۵ تومان');
    expect(show(5n, 'IRR', fa)).toBe('۰٫۵ تومان');
    expect(show(0n, 'IRR', fa)).toBe('۰ تومان');
    expect(show(-1_250n, 'IRR')).toBe('-125 toman');
    expect(show(MAX_AMOUNT, 'IRR')).toBe('922,337,203,685,477,580.7 toman');
  });

  it('shows currencies with 0, 2 and 3 decimals', () => {
    expect(show(1_250n, 'JPY')).toBe('JPY 1,250');
    expect(show(123_450n, 'USD')).toBe('USD 1,234.50');
    expect(show(-5n, 'USD')).toBe('-USD 0.05');
    expect(show(1_500n, 'KWD')).toBe('KWD 1.500');
    expect(show(9_007_199_254_740_993n, 'EUR')).toBe('EUR 90,071,992,547,409.93');
  });
});

describe('typed amounts', () => {
  it.each([
    ['۱۲۵۰۰', 'IRR', 125_000n],
    ['۱۲٬۵۰۰', 'IRR', 125_000n],
    ['12,500', 'IRR', 125_000n],
    ['12 500', 'IRR', 125_000n],
    ['١٢،٥٠٠', 'IRR', 125_000n],
    ['۱۲٫۵', 'IRR', 125n],
    ['12/5', 'IRR', 125n],
    ['0.5', 'IRR', 5n],
    ['0', 'IRR', 0n],
    ['-0', 'IRR', 0n],
    ['1,234.5', 'USD', 123_450n],
    ['1.5', 'KWD', 1_500n],
    ['1250', 'JPY', 1_250n],
    ['900719925474099.3', 'IRR', 9_007_199_254_740_993n],
  ] as const)('reads %j %s', (input, currency, amount) =>
    expect(parseMoney(input, currency)).toEqual({ ok: true, money: { amount, currency } }),
  );

  it.each([
    ['', 'IRR', 'empty'],
    ['هزار', 'IRR', 'format'],
    ['1,5', 'IRR', 'format'],
    ['1,50,000', 'IRR', 'format'],
    ['1.500.000', 'IRR', 'format'],
    ['1e5', 'IRR', 'format'],
    ['12.', 'IRR', 'format'],
    ['12.55', 'IRR', 'too_precise'],
    ['1.500', 'IRR', 'too_precise'],
    ['1.234', 'USD', 'too_precise'],
    ['1.5', 'JPY', 'too_precise'],
    ['-5', 'IRR', 'negative'],
    ['9223372036854775807', 'IRR', 'too_large'],
  ] as const)('refuses %j %s: %s', (input, currency, reason) =>
    expect(parseMoney(input, currency)).toEqual({ ok: false, reason }),
  );

  it('reads negative amounts only where they are allowed', () => {
    for (const input of ['-125', '−۱۲۵']) {
      expect(parseMoney(input, 'IRR', { allowNegative: true })).toEqual({
        ok: true,
        money: rials(-1_250n),
      });
    }
  });
});

describe('JSON', () => {
  it('travels as text and comes back exactly', () => {
    for (const amount of [0n, -1n, 2n ** 53n + 1n, MAX_AMOUNT, -MAX_AMOUNT]) {
      const text = JSON.stringify(toJson(rials(amount)));
      expect(moneySchema.parse(JSON.parse(text))).toEqual(rials(amount));
    }
    expect(JSON.stringify(toJson(rials(12n)))).toBe('{"amount":"12","currency":"IRR"}');
  });

  it.each([
    { amount: 12, currency: 'IRR' },
    { amount: '1.5', currency: 'IRR' },
    { amount: '9223372036854775808', currency: 'IRR' },
    { amount: '1', currency: 'IRT' },
    { amount: '1', currency: 'toString' },
  ])('refuses %j', (value) => expect(moneySchema.safeParse(value).success).toBe(false));
});

it('no column of the database is a float', () => {
  expect(readFileSync('prisma/schema.prisma', 'utf8')).not.toMatch(/\b(Float|Decimal)\b/);
});

it('becomes a number for a bank only when nothing is lost', () => {
  expect(toExactNumber({ amount: 1_000_000_000n })).toBe(1_000_000_000);
  expect(() => toExactNumber({ amount: 2n ** 53n + 1n })).toThrow(RangeError);
});
