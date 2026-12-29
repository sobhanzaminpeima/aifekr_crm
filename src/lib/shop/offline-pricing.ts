import type { CurrencyCode } from '@/lib/money';
import { AppError } from '@/lib/errors';
import { priceOrder, isPrice } from './pricing';
import type { Quote, Wanted } from './quote';

export type OfflineItem = {
  variantId: string;
  sku: string;
  barcode: string | null;
  title: string;
  productId: string;
  unitPrice: string;
  taxIncluded: boolean;
  taxRate: number;
  tracked: boolean;
};
export type OfflineSale = {
  position: number;
  lines: Wanted[];
  total: string;
  currency: string;
};
export type Register = { shiftId: string; device: string };
export type Session = Register & { id: string };

/** Identical tax and currency arithmetic in the disconnected page and the server.
 * Prices come from the branch snapshot. No coupons, shipping or discretionary discounts. */
export function offlineQuote(
  items: OfflineItem[],
  wanted: Wanted[],
  currency: CurrencyCode,
): Quote {
  const byId = new Map(items.map((i) => [i.variantId, i]));
  const lines = wanted.map(({ variantId, quantity }) => {
    const item = byId.get(variantId);
    if (!item) throw new AppError('shop.gone');
    return { ...item, unitPrice: BigInt(item.unitPrice), quantity, free: null };
  });
  const amounts = priceOrder(lines, null, 0n, currency);
  if (!isPrice(amounts.total, currency)) throw new AppError('shop.amount');
  return {
    ...amounts,
    currency,
    delivery: 'pickup',
    zoneId: null,
    gone: [],
    rule: null,
    problem: null,
    lines: lines.map((l, i) => ({ ...l, ...amounts.lines[i]! })),
  };
}
