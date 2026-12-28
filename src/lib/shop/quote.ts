import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import type { CurrencyCode } from '@/lib/money';
import { titleOf } from './catalog';
import { orderFreight, type FreightInput } from './shipping';
import { rulesFor, type CodeProblem, type FoundRule } from './discounts';
import { bestRule, priceOrder, subtotalOf, type LineAmounts, type Rule } from './pricing';
import { shippingFor, shopSetting } from './setting';
import { offer } from './stock';

export type Wanted = { variantId: string; quantity: number };
export type QuoteLine = LineAmounts & {
  variantId: string;
  productId: string;
  title: string;
  sku: string;
  quantity: number;
  unitPrice: bigint;
  taxRate: number;
  taxIncluded: boolean;
  tracked: boolean;
  /** Null: this product has no stock to count. */
  free: number | null;
};
export type Quote = {
  delivery: string;
  zoneId: string | null;
  currency: CurrencyCode;
  lines: QuoteLine[];
  /** What was wanted and is no longer sold. */
  gone: string[];
  rule: (Rule & { id?: string; title?: string; code?: string | null }) | null;
  problem: CodeProblem | 'too_small' | null;
  subtotal: bigint;
  discountTotal: bigint;
  taxTotal: bigint;
  shipping: bigint;
  total: bigint;
};

/** The same variant twice is one line. The order stays as it was wanted. */
export function gather(wanted: readonly Wanted[]): Wanted[] {
  const all = new Map<string, number>();
  for (const { variantId, quantity } of wanted) {
    if (!Number.isSafeInteger(quantity) || quantity < 1) throw new AppError('shop.invalid');
    all.set(variantId, (all.get(variantId) ?? 0) + quantity);
  }
  if ([...all.values()].some((quantity) => quantity > 999)) throw new AppError('shop.too_many');
  return [...all].map(([variantId, quantity]) => ({ variantId, quantity }));
}

type Options = {
  branchId?: string;
  code?: string | null;
  /** What a colleague gives. It takes the place of every other discount. */
  hand?: Rule | null;
  /** Instead of the fee of the settings. */
  shipping?: FreightInput;
};
/** What these goods cost now, with everything read from the database: never from a buyer or a model. */
export async function quote(
  scope: TenantScope,
  wanted: readonly Wanted[],
  { branchId, code = null, hand = null, shipping }: Options = {},
): Promise<Quote> {
  const { tx } = scope;
  const all = gather(wanted);
  const setting = await shopSetting(scope);
  const { currency } = setting;
  const found = await tx.productVariant.findMany({
    where: {
      id: { in: all.map(({ variantId }) => variantId) },
      enabled: true,
      product: { status: 'active', currency },
    },
    select: {
      id: true,
      sku: true,
      values: true,
      price: true,
      product: {
        select: {
          id: true,
          name: true,
          trackStock: true,
          taxRate: { select: { rate: true, included: true } },
        },
      },
    },
  });
  const of = new Map(found.map((variant) => [variant.id, variant]));
  const ids = [...of.keys()];
  const { free, prices } = await offer(scope, ids, currency, branchId);
  const lines = all.flatMap(({ variantId, quantity }) => {
    const variant = of.get(variantId);
    if (!variant) return [];
    const { product } = variant;
    return [
      {
        variantId,
        quantity,
        productId: product.id,
        title: titleOf(product.name, variant.values),
        sku: variant.sku,
        unitPrice: prices.get(variantId) ?? variant.price,
        taxRate: product.taxRate?.rate ?? 0,
        taxIncluded: product.taxRate?.included ?? false,
        tracked: product.trackStock,
        free: product.trackStock ? (free.get(variantId) ?? 0) : null,
      },
    ];
  });
  const goods = subtotalOf(lines);
  let rule: FoundRule | Rule | null = hand;
  let problem: Quote['problem'] = null;
  if (!hand) {
    const { rules, problem: wrong } = await rulesFor(scope, code, currency);
    rule = bestRule(goods, rules, currency);
    const own = code && !wrong ? rules.find((one) => one.code) : undefined;
    problem = wrong ?? (own?.minOrder && goods < own.minOrder ? 'too_small' : null);
  }
  const freight = await orderFreight(scope, goods, currency, branchId, shipping);
  const amounts = priceOrder(
    lines,
    rule,
    lines.length === 0 ? 0n : (freight.fee ?? shippingFor(goods, setting)),
    currency,
  );
  return {
    ...amounts,
    delivery: freight.delivery,
    zoneId: freight.zoneId,
    currency,
    rule,
    problem,
    lines: lines.map((line, index) => ({ ...line, ...amounts.lines[index]! })),
    gone: all.filter(({ variantId }) => !of.has(variantId)).map(({ variantId }) => variantId),
  };
}
