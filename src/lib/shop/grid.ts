import type { VariantCells } from '@/components/products/variants';
import type { CurrencyCode } from '@/lib/money';
import { combinations, keyOf } from './catalog';

type Variant = { id: string; values: string[]; price: bigint; enabled: boolean };
type Product<V> = {
  name: string;
  currency: CurrencyCode;
  options: { name: string; values: string[] }[];
  variants: V[];
};

/**
 * The variants of a product as rows and columns: the first option down, the others across. With only
 * one option its values stand across, because sizes are read that way.
 */
export function gridOf<V extends Variant>(product: Product<V>, stockOf: (variant: V) => number) {
  const { options, variants, currency } = product;
  const first = options.length > 1 ? options[0] : undefined;
  const rest = first ? options.slice(1) : options;
  const rows = (first?.values ?? [rest[0]?.name ?? product.name]).map((name, index) => ({
    id: String(index),
    name,
  }));
  const across = combinations(rest);
  const columns = across.map((values, index) => ({ id: String(index), name: values.join('، ') }));
  const byKey = new Map(variants.filter(({ enabled }) => enabled).map((v) => [keyOf(v.values), v]));
  const cells: Record<string, VariantCells[string]> = {};
  const variantAt: Record<string, string> = {};
  rows.forEach((row, r) => {
    const line: Record<string, NonNullable<VariantCells[string][string]>> = {};
    across.forEach((values, c) => {
      const variant = byKey.get(keyOf(first ? [first.values[r]!, ...values] : values));
      if (!variant) return;
      line[String(c)] = {
        stock: stockOf(variant),
        price: { amount: variant.price, currency },
      };
      variantAt[`${row.id},${c}`] = variant.id;
    });
    cells[row.id] = line;
  });
  return { rows, columns, cells, variantAt };
}
