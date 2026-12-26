import { z } from 'zod';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { barcodeOf } from './barcode';
import { titleOf } from './catalog';
import { currencyOf, look } from './common';

export const MAX_LABELS = 300;
const wanted = z
  .array(z.strictObject({ variantId: z.uuid(), copies: z.int().min(1).max(100) }))
  .min(1)
  .max(250);

/** The labels in the order that was asked for, each as often as wanted. */
export async function labels(scope: TenantScope, raw: z.input<typeof wanted>) {
  await look(scope, 'product.view');
  const items = wanted.parse(raw);
  if (items.reduce((sum, { copies }) => sum + copies, 0) > MAX_LABELS)
    throw new AppError('shop.too_many');
  const rows = await scope.tx.productVariant.findMany({
    where: { id: { in: items.map(({ variantId }) => variantId) } },
    select: {
      id: true,
      values: true,
      sku: true,
      barcode: true,
      price: true,
      product: { select: { name: true, currency: true } },
    },
  });
  const known = new Map(rows.map((row) => [row.id, row]));
  return items.flatMap(({ variantId, copies }) => {
    const row = known.get(variantId);
    if (!row) throw new AppError('not_found');
    const code = row.barcode ?? row.sku;
    const label = {
      variantId,
      title: titleOf(row.product.name, row.values),
      price: { amount: row.price, currency: currencyOf(row.product.currency) },
      code,
      ...barcodeOf(code),
    };
    return Array.from({ length: copies }, (_, copy) => ({ ...label, key: `${variantId}-${copy}` }));
  });
}
