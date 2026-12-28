'use client';

import { useState } from 'react';
import { VariantGrid } from '@/components/products/variant-grid';
import type { VariantCells, VariantField } from '@/components/products/variants';
import { saveGrid, type GridChange } from '../actions';

type ProductGridProps = {
  business: string;
  productId: string;
  branchId: string;
  rows: { id: string; name: string }[];
  columns: { id: string; name: string }[];
  cells: VariantCells;
  /** The id of the variant in each cell, by «row,column». */
  variantAt: Record<string, string>;
  fields: VariantField[];
  readOnly: boolean;
};

export function ProductGrid(props: ProductGridProps) {
  const { business, productId, branchId, variantAt, readOnly, cells, ...grid } = props;
  // One for each saved state: pressing twice counts once.
  const [nonce, setNonce] = useState(() => crypto.randomUUID());
  return (
    <VariantGrid
      {...grid}
      cells={cells}
      docked
      onSave={
        readOnly
          ? undefined
          : async (changes) => {
              const problem = await saveGrid(business, {
                productId,
                branchId,
                nonce,
                changes: changes.flatMap((change): GridChange[] => {
                  const { row, column, field, value } = change;
                  const variantId = variantAt[`${row},${column}`];
                  if (!variantId || field === 'count') return [];
                  if (field === 'price') return [{ variantId, price: value.amount }];
                  return [{ variantId, seen: cells[row]![column]!.stock, stock: value }];
                }),
              });
              if (!problem) setNonce(crypto.randomUUID());
              return problem;
            }
      }
    />
  );
}
