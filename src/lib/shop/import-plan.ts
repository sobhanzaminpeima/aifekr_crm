import { searchText } from '@/lib/text/normalize';
import { keyOf, LIMITS } from './catalog';
import { nameKey, type ProductReason, type ProductRow } from './import-read';

// What one row of a file means for the shop as it is now. A pure decision: the preview shows the
// same as the import does later, only with the shop of that moment.

export type KnownVariant = {
  id: string;
  productId: string;
  sku: string;
  barcode: string | null;
  key: string;
};
export type KnownProduct = {
  id: string;
  searchName: string;
  options: { name: string; values: string[] }[];
  variants: KnownVariant[];
};
export type Known = {
  /** By the codes of the rows. */
  bySku: ReadonlyMap<string, KnownVariant>;
  byBarcode: ReadonlyMap<string, KnownVariant>;
  /** By the names of the rows, without the archived ones. */
  byName: ReadonlyMap<string, readonly KnownProduct[]>;
  /** Every code of the whole file: a product with such a code has its own row there. */
  codes: ReadonlySet<string>;
};
export type Decision =
  | { do: 'update'; variant: KnownVariant }
  | { do: 'join'; product: KnownProduct; values: string[] }
  | { do: 'create' }
  | { do: 'refuse'; reason: ProductReason };

const refuse = (reason: ProductReason): Decision => ({ do: 'refuse', reason });

/** The values of a row in the order that the product has. Null: these are other options. */
export function valuesFor(row: ProductRow, options: readonly { name: string }[]): string[] | null {
  if (row.options.length !== options.length) return null;
  const values = options.map(
    ({ name }) => row.options.find((one) => searchText(one.name) === searchText(name))?.value,
  );
  return values.every((value) => value !== undefined) ? values : null;
}

export function decide(row: ProductRow, known: Known): Decision {
  const bySku = row.sku && known.bySku.get(row.sku);
  if (bySku) return { do: 'update', variant: bySku };
  const byBarcode = row.barcode && known.byBarcode.get(row.barcode);
  if (byBarcode)
    // The barcode belongs to goods that the shop knows by another code.
    return row.sku ? refuse('other_code') : { do: 'update', variant: byBarcode };
  if (!row.name) return refuse('product_unknown');
  const same = known.byName.get(nameKey(row)) ?? [];
  const isInFile = ({ variants }: KnownProduct) =>
    variants.length > 0 && variants.every(({ sku }) => known.codes.has(sku));
  if (!row.options.length) {
    const simple = same.filter(({ options }) => options.length === 0);
    const [only] = simple;
    if (!row.sku && simple.length === 1 && only?.variants[0])
      return { do: 'update', variant: only.variants[0] };
    if (same.length > simple.length) return refuse('other_options');
    // Two products may have one name, but only when the file knows both of them.
    if (!simple.every(isInFile)) return refuse('other_code');
  } else {
    for (const product of same) {
      const values = valuesFor(row, product.options);
      if (!values) continue;
      const variant = product.variants.find(({ key }) => key === keyOf(values));
      if (!variant) {
        const isFull =
          product.variants.length >= LIMITS.variants ||
          product.options.some(
            (option, index) =>
              option.values.length >= LIMITS.values &&
              !option.values.some((value) => searchText(value) === searchText(values[index]!)),
          );
        return isFull ? refuse('too_many_variants') : { do: 'join', product, values };
      }
      return row.sku ? refuse('other_code') : { do: 'update', variant };
    }
    if (same.length) return refuse('other_options');
  }
  return row.price === undefined ? refuse('price_missing') : { do: 'create' };
}
