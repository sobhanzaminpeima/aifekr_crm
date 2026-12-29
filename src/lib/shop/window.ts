import { z } from 'zod';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { parseMoney, type CurrencyCode } from '@/lib/money';
import { searchText } from '@/lib/text/normalize';
import { offer } from './stock';
import { literal } from './catalog';

export async function listings(
  s: TenantScope,
  branchId: string,
  currency: CurrencyCode,
  q: URLSearchParams,
) {
  const bound = (name: string) => {
    const raw = q.get(name);
    if (!raw) return null;
    const n = parseMoney(raw, currency);
    if (!n.ok) throw new AppError('shop.invalid');
    return n.money.amount;
  };
  const low = bound('min'),
    high = bound('max');
  const term = searchText((q.get('q') ?? '').slice(0, 120));
  const category = q.get('category') || undefined;
  const skip = z.coerce
    .number()
    .int()
    .min(0)
    .max(1000000)
    .parse(q.get('skip') ?? 0);
  const rows = await s.tx.product.findMany({
    where: {
      currency,
      status: 'active',
      variants: { some: { enabled: true } },
      ...(category
        ? {
            category: {
              deletedAt: null,
              OR: [{ id: z.uuid().parse(category) }, { parentId: category }],
            },
          }
        : {}),
      ...(term ? { searchName: { contains: literal(term) } } : {}),
    },
    select: {
      name: true,
      id: true,
      description: true,
      trackStock: true,
      variants: { where: { enabled: true }, select: { id: true, price: true } },
    },
    orderBy: { id: 'desc' },
    take: 25,
    skip,
  });
  const next = rows.length > 24;
  if (next) rows.pop();
  const { prices, free } = await offer(
    s,
    rows.flatMap((row) => row.variants.map((v) => v.id)),
    currency,
    branchId,
  );
  const products = rows.flatMap((row) => {
    const options = row.variants
      .map((v) => ({
        price: prices.get(v.id) ?? v.price,
        available: !row.trackStock || (free.get(v.id) ?? 0) > 0,
      }))
      .filter(
        (v) =>
          (low === null || v.price >= low) &&
          (high === null || v.price <= high) &&
          (!q.has('stock') || v.available),
      )
      .sort(
        (a, b) =>
          Number(b.available) - Number(a.available) ||
          (a.price < b.price ? -1 : a.price > b.price ? 1 : 0),
      );
    return options[0]
      ? [{ id: row.id, name: row.name, description: row.description, ...options[0] }]
      : [];
  });
  const more = new URLSearchParams(q);
  more.set('skip', String(skip + 24));
  return { products, more: next ? '/?' + more.toString() : null };
}
