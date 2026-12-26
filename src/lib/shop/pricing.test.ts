import { describe, expect, it } from 'vitest';
import { averageCost } from './cost';
import {
  bestRule,
  discountOf,
  priceOrder,
  returnValue,
  stepOf,
  type PricedLine,
  type Rule,
} from './pricing';

const line = (unitPrice: bigint, quantity = 1, taxRate = 0, taxIncluded = false): PricedLine => ({
  unitPrice,
  quantity,
  taxRate,
  taxIncluded,
});
const percent = (value: bigint, more: Partial<Rule> = {}): Rule => ({
  kind: 'percent',
  value,
  ...more,
});

describe('the price of an order', () => {
  it('takes the discount first, then the tax, then adds the shipping', () => {
    // 2 × 100,000 toman, 10% off, 10% tax, 30,000 toman shipping.
    const result = priceOrder([line(1_000_000n, 2, 1000)], percent(1000n), 300_000n, 'IRR');
    expect(result).toEqual({
      lines: [{ discount: 200_000n, tax: 180_000n, total: 1_980_000n }],
      subtotal: 2_000_000n,
      discountTotal: 200_000n,
      taxTotal: 180_000n,
      shipping: 300_000n,
      total: 2_280_000n,
    });
  });

  it('finds the tax inside a price that already holds it', () => {
    const { lines, total } = priceOrder([line(1_100_000n, 1, 1000, true)], null, 0n, 'IRR');
    expect(lines).toEqual([{ discount: 0n, tax: 100_000n, total: 1_100_000n }]);
    expect(total).toBe(1_100_000n);
  });

  it('keeps to the most, the smallest order and the value of the goods', () => {
    expect(discountOf(1_000_000n, percent(5000n, { most: 200_000n }), 'IRR')).toBe(200_000n);
    expect(discountOf(990_000n, percent(1000n, { minOrder: 1_000_000n }), 'IRR')).toBe(0n);
    expect(discountOf(1_000_000n, percent(1000n, { minOrder: 1_000_000n }), 'IRR')).toBe(100_000n);
    expect(discountOf(50_000n, { kind: 'amount', value: 90_000n }, 'IRR')).toBe(50_000n);
    expect(discountOf(50_000n, null, 'IRR')).toBe(0n);
  });

  it('rounds to a whole toman, half upwards, and to a cent for dollars', () => {
    // 9.5% of 1,235 toman is 117.325 toman.
    expect(discountOf(12_350n, percent(950n), 'IRR')).toBe(1_170n);
    expect(discountOf(50n, percent(1000n), 'IRR')).toBe(10n); // half a toman
    expect(discountOf(1_005n, percent(1000n), 'USD')).toBe(101n);
  });

  it('counts only one discount: the best for the buyer', () => {
    const [a, b] = [percent(1000n), { kind: 'amount', value: 300_000n } as Rule];
    expect(bestRule(1_000_000n, [a, b], 'IRR')).toBe(b);
    expect(bestRule(9_000_000n, [a, b], 'IRR')).toBe(a);
    expect(bestRule(9_000_000n, [percent(1000n, { minOrder: 10_000_000n })], 'IRR')).toBeNull();
  });

  it.each([
    [[line(1_005n)], 0n],
    [[line(-10n)], 0n],
    [[line(1_000n, 0)], 0n],
    [[line(1_000n, 1.5)], 0n],
    [[line(1_000n, 1, 10_001)], 0n],
    [[line(1_000n)], 5n],
    [[line(2n ** 62n)], 0n],
  ])('refuses amounts that nobody can pay', (lines, shipping) => {
    expect(() => priceOrder(lines, null, shipping, 'IRR')).toThrow('shop.amount');
  });
});

/** Always the same numbers, so a failure can be repeated. */
function numbers(seed: number) {
  let state = seed;
  return (max: number) => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return Math.floor((state / 2 ** 32) * max);
  };
}

describe('for any order', () => {
  it('the lines add up, no amount is negative and nothing is below a toman or a cent', () => {
    const next = numbers(8);
    for (let round = 0; round < 5_000; round++) {
      const currency = next(2) ? 'IRR' : 'USD';
      const step = stepOf(currency);
      const lines = Array.from({ length: 1 + next(8) }, () =>
        line(
          BigInt(next(next(4) ? 5_000 : 90_000_000)) * step,
          1 + next(next(3) ? 4 : 999),
          next(3) ? next(2_500) : 0,
          next(2) === 0,
        ),
      );
      const rule: Rule | null = [
        null,
        percent(BigInt(1 + next(10_000))),
        percent(BigInt(1 + next(10_000)), { most: BigInt(1 + next(9_000)) * step }),
        { kind: 'amount' as const, value: BigInt(1 + next(400_000)) * step },
      ][next(4)]!;
      const shipping = BigInt(next(90_000)) * step;
      const what = JSON.stringify({ round, currency });
      const order = priceOrder(lines, rule, shipping, currency);

      const sum = (of: (l: (typeof order.lines)[number], i: number) => bigint) =>
        order.lines.reduce((all, one, index) => all + of(one, index), 0n);
      expect(sum(({ total }) => total) + shipping, what).toBe(order.total);
      expect(
        sum(({ discount }) => discount),
        what,
      ).toBe(order.discountTotal);
      expect(
        sum(({ tax }) => tax),
        what,
      ).toBe(order.taxTotal);
      const outside = sum(({ tax }, index) => (lines[index]!.taxIncluded ? 0n : tax));
      expect(order.subtotal - order.discountTotal + outside + shipping, what).toBe(order.total);
      expect(order.discountTotal <= order.subtotal, what).toBe(true);
      if (rule?.most != null) expect(order.discountTotal <= rule.most, what).toBe(true);
      for (const [index, { discount, tax, total }] of order.lines.entries()) {
        const { unitPrice, quantity, taxRate, taxIncluded } = lines[index]!;
        const gross = unitPrice * BigInt(quantity);
        for (const amount of [discount, tax, total]) {
          expect(amount >= 0n && amount % step === 0n, what).toBe(true);
        }
        expect(discount <= gross, what).toBe(true);
        expect(total, what).toBe(gross - discount + (taxIncluded ? 0n : tax));
        // Not further from the exact tax than half a step.
        const [left, rate] = [gross - discount, BigInt(taxRate)];
        const base = taxIncluded ? 10_000n + rate : 10_000n;
        const away = tax * base - left * rate;
        expect(2n * (away < 0n ? -away : away) <= step * base, what).toBe(true);
      }
    }
  });

  it('pieces that come back are together worth exactly what was paid for the line', () => {
    const next = numbers(80);
    for (let round = 0; round < 2_000; round++) {
      const quantity = 1 + next(40);
      const total = BigInt(next(5_000_000)) * 10n;
      let [back, worth] = [0, 0n];
      while (back < quantity) {
        const count = 1 + next(quantity - back);
        const value = returnValue({ total, quantity }, back, count, 'IRR');
        expect(value >= 0n && value % 10n === 0n).toBe(true);
        worth += value;
        back += count;
      }
      expect(worth).toBe(total);
      expect(() => returnValue({ total, quantity }, back, 1, 'IRR')).toThrow('shop.too_many');
    }
  });
});

// The cases of AIFekr, src/lib/inventory/stock.test.ts at 1e55843, in whole numbers.
describe('the average cost', () => {
  it.each([
    [0, 0n, 10, 500n, 500n],
    [10, 500n, 10, 700n, 600n],
    [-2, 900n, 4, 300n, 300n],
    [10, 500n, 0, 900n, 500n],
    [3, 100n, 4, 101n, 101n], // 100.57
    [1, 1n, 1, 2n, 2n], // half goes up
  ])('%i at %i and %i at %i', (onHand, current, incoming, unitCost, expected) => {
    expect(averageCost(onHand, current, incoming, unitCost)).toBe(expected);
  });
});
