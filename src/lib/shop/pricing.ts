import { AppError } from '@/lib/errors';
import { MAX_AMOUNT, money, split, type CurrencyCode } from '@/lib/money';

// The only place that calculates what an order costs, for the cart, the bot, the agents and the
// orders that a person writes. The order of the steps is fixed:
//   1. price × number for each line;
//   2. one discount, never two: what it takes away is split over the lines by their value;
//   3. the tax of each line, on what is left of it;
//   4. the shipping, without tax and without discount.
// The total is the sum of the lines and the shipping, so a printed order always adds up.

export type Rule = {
  kind: 'percent' | 'amount';
  /** Hundredths of a percent (1000 is 10%), or an amount. */
  value: bigint;
  /** The most that a percentage takes away. */
  most?: bigint | null;
  /** Below this value of the goods it does not count. */
  minOrder?: bigint | null;
};
export type PricedLine = {
  quantity: number;
  unitPrice: bigint;
  /** Hundredths of a percent. */
  taxRate: number;
  /** The price already holds the tax. */
  taxIncluded: boolean;
};
export type LineAmounts = { discount: bigint; tax: bigint; total: bigint };
export type OrderAmounts = {
  lines: LineAmounts[];
  subtotal: bigint;
  discountTotal: bigint;
  taxTotal: bigint;
  shipping: bigint;
  total: bigint;
};

const WHOLE = 10_000n;

/** The smallest part that a price has: people pay in tomans, so nothing is split below one toman. */
export const stepOf = (currency: CurrencyCode): bigint => (currency === 'IRR' ? 10n : 1n);

/** A price that people can really pay. */
export const isPrice = (amount: bigint, currency: CurrencyCode): boolean =>
  amount >= 0n && amount <= MAX_AMOUNT / 1_000_000n && amount % stepOf(currency) === 0n;

/** Divides to whole steps; exactly half goes up. Never for negative numbers. */
function toSteps(numerator: bigint, denominator: bigint, step: bigint): bigint {
  const whole = denominator * step;
  return ((2n * numerator + whole) / (2n * whole)) * step;
}

/** What a rule takes away from goods of this value: never more than they are worth. */
export function discountOf(subtotal: bigint, rule: Rule | null, currency: CurrencyCode): bigint {
  if (!rule || subtotal < (rule.minOrder ?? 0n)) return 0n;
  const step = stepOf(currency);
  const wanted = rule.kind === 'amount' ? rule.value : toSteps(subtotal * rule.value, WHOLE, step);
  const limited = rule.most != null && wanted > rule.most ? rule.most : wanted;
  return limited > subtotal ? subtotal : limited;
}

/** Of several discounts only one counts: the one that is best for the buyer, the first of equals. */
export function bestRule<R extends Rule>(
  subtotal: bigint,
  rules: readonly R[],
  currency: CurrencyCode,
): R | null {
  let best: { rule: R; amount: bigint } | null = null;
  for (const rule of rules) {
    const amount = discountOf(subtotal, rule, currency);
    if (amount > (best?.amount ?? 0n)) best = { rule, amount };
  }
  return best?.rule ?? null;
}

export const subtotalOf = (lines: readonly Pick<PricedLine, 'quantity' | 'unitPrice'>[]): bigint =>
  lines.reduce((sum, { quantity, unitPrice }) => sum + unitPrice * BigInt(quantity), 0n);

export function priceOrder(
  lines: readonly PricedLine[],
  rule: Rule | null,
  shipping: bigint,
  currency: CurrencyCode,
): OrderAmounts {
  const step = stepOf(currency);
  const isRight =
    isPrice(shipping, currency) &&
    lines.every(
      ({ quantity, unitPrice, taxRate }) =>
        Number.isSafeInteger(quantity) &&
        quantity > 0 &&
        isPrice(unitPrice, currency) &&
        Number.isSafeInteger(taxRate) &&
        taxRate >= 0 &&
        taxRate <= Number(WHOLE),
    );
  if (!isRight) throw new AppError('shop.amount');
  const values = lines.map(({ quantity, unitPrice }) => unitPrice * BigInt(quantity));
  const subtotal = values.reduce((sum, value) => sum + value, 0n);
  const discountTotal = discountOf(subtotal, rule, currency);
  // Split in whole steps, so that no line gets a part of a toman.
  const shares =
    discountTotal > 0n
      ? split(money(discountTotal / step, currency), values).map(({ amount }) => amount * step)
      : values.map(() => 0n);
  const priced = lines.map(({ taxRate, taxIncluded }, index): LineAmounts => {
    const discount = shares[index]!;
    const left = values[index]! - discount;
    const rate = BigInt(taxRate);
    const tax = taxIncluded
      ? toSteps(left * rate, WHOLE + rate, step)
      : toSteps(left * rate, WHOLE, step);
    return { discount, tax, total: taxIncluded ? left : left + tax };
  });
  const total = priced.reduce((sum, line) => sum + line.total, shipping);
  // Also refuses what a bigint column cannot hold.
  money(total, currency);
  return {
    lines: priced,
    subtotal,
    discountTotal,
    taxTotal: priced.reduce((sum, { tax }) => sum + tax, 0n),
    shipping,
    total,
  };
}

/**
 * What `count` more pieces of a line are worth when `before` have already come back. All returns
 * of a line together are exactly its total, in whichever steps they come.
 */
export function returnValue(
  { total, quantity }: { total: bigint; quantity: number },
  before: number,
  count: number,
  currency: CurrencyCode,
): bigint {
  if (count < 1 || before < 0 || before + count > quantity) throw new AppError('shop.too_many');
  const step = stepOf(currency);
  const upTo = (pieces: number) =>
    pieces === quantity ? total : ((total * BigInt(pieces)) / (BigInt(quantity) * step)) * step;
  return upTo(before + count) - upTo(before);
}

/** The rule as it is kept with an order. JSON has no numbers of this size. */
export const ruleToJson = (rule: Rule | null) =>
  rule && {
    kind: rule.kind,
    value: rule.value.toString(),
    most: rule.most?.toString() ?? null,
    minOrder: rule.minOrder?.toString() ?? null,
  };
