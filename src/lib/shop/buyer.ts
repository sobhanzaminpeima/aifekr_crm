import { literal } from './catalog';
import { shopSetting } from './setting';
import { offer } from './stock';
import type { TenantScope } from '@/lib/db';
import { searchText } from '@/lib/text/normalize';

// What a buyer may see of the catalogue: only what is sold now, and never a cost or an exact stock.

const sold = (currency: string) => ({
  status: 'active' as const,
  currency,
  variants: { some: { enabled: true } },
});

/** Categories with something in them, or in one below them. */
export async function buyerCategories(scope: TenantScope, parentId: string | null) {
  const { currency } = await shopSetting(scope);
  const has = { products: { some: sold(currency) } };
  return scope.tx.productCategory.findMany({
    where: {
      parentId,
      deletedAt: null,
      OR: [has, { children: { some: { deletedAt: null, ...has } } }],
    },
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    select: { id: true, name: true },
  });
}

/** One more than asked for says that there is another page. */
export async function buyerProducts(
  scope: TenantScope,
  {
    categoryId,
    text,
    skip = 0,
    take,
  }: {
    categoryId?: string;
    text?: string;
    skip?: number;
    take: number;
  },
) {
  const { currency } = await shopSetting(scope);
  const term = searchText(text ?? '');
  if (text !== undefined && !term) return [];
  return scope.tx.product.findMany({
    where: {
      ...sold(currency),
      ...(categoryId ? { categoryId } : {}),
      ...(term ? { searchName: { contains: literal(term) } } : {}),
    },
    orderBy: { id: 'desc' },
    skip,
    take: take + 1,
    select: { id: true, name: true },
  });
}

/** One product with its options and, for every variant that is sold, whether it is there. */
export async function buyerProduct(scope: TenantScope, id: string, branchId?: string) {
  const { currency } = await shopSetting(scope);
  const row = await scope.tx.product.findFirst({
    where: { id, ...sold(currency) },
    select: {
      id: true,
      name: true,
      description: true,
      trackStock: true,
      options: {
        where: { values: { isEmpty: false } },
        orderBy: { position: 'asc' },
        select: { name: true, values: true },
      },
      variants: {
        where: { enabled: true },
        orderBy: { position: 'asc' },
        select: { id: true, values: true, price: true, compareAt: true, sku: true },
      },
    },
  });
  if (!row) return null;
  const ids = row.variants.map((variant) => variant.id);
  const { free, prices } = await offer(scope, ids, currency, branchId);
  return {
    ...row,
    currency,
    variants: row.variants.map((variant) => ({
      ...variant,
      price: prices.get(variant.id) ?? variant.price,
      compareAt: prices.has(variant.id) ? null : variant.compareAt,
      /** Null: as many as wanted. */
      free: row.trackStock ? (free.get(variant.id) ?? 0) : null,
    })),
  };
}
export type BuyerProduct = NonNullable<Awaited<ReturnType<typeof buyerProduct>>>;
export const isThere = ({ free }: { free: number | null }): boolean => free === null || free > 0;

/** The product of a variant, for a button that knows only the variant. */
export async function buyerVariant(scope: TenantScope, variantId: string, branchId?: string) {
  const row = await scope.tx.productVariant.findFirst({
    where: { id: variantId },
    select: { productId: true },
  });
  const product = row && (await buyerProduct(scope, row.productId, branchId));
  const variant = product?.variants.find((one) => one.id === variantId);
  return product && variant ? { product, variant } : null;
}
