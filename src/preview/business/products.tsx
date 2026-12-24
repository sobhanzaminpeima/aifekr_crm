'use client';

import { PackagePlus } from 'lucide-react';
import { useState } from 'react';
import { VariantGrid } from '@/components/products/variant-grid';
import { Segments } from '@/components/shell/segments';
import { Button } from '@/components/ui/button';
import { SelectField } from '@/components/ui/text-field';
import { formatNumber } from '@/lib/text/digits';
import { business } from '@/messages/preview';
import { swatches } from '../samples';
import type { Product, ProductId } from './data';
import { AddProduct } from './product-new';
import { Page } from './gate';
import { useBusiness } from './store';

const text = business.products;

/** The rows and columns of a product for the grid. */
export const gridOf = (product: Product) => ({
  rows: product.rows.map((id) => ({ id, name: text.colours[id], colour: swatches[id] })),
  columns: product.columns.map((id) => ({
    id,
    name: Number.isNaN(Number(id)) ? id : formatNumber(Number(id), 'fa'),
  })),
});

export function Products() {
  const { stock, products, changeStock, state } = useBusiness();
  const [chosen, setChosen] = useState<ProductId>('ava');
  const product = products.find(({ id }) => id === chosen)!;
  // On the first day only the own products are there.
  const own = products.filter(({ id }) => state !== 'empty' || id.startsWith('new-'));
  const options = own.map(({ id, name }) => ({ value: id, label: name }));
  const add = (
    <AddProduct
      onAdded={setChosen}
      trigger={
        <Button variant="primary">
          <PackagePlus aria-hidden />
          {text.add}
        </Button>
      }
    />
  );
  return (
    <Page
      title={business.screens.products}
      text={text.text}
      actions={add}
      empty={own.length === 0 && { title: text.emptyTitle, text: text.emptyText, action: add }}
    >
      <div className="max-w-md md:hidden">
        <SelectField
          name="product"
          label={business.orders.product}
          required
          value={chosen}
          options={options}
          onChange={(event) => setChosen(event.target.value as ProductId)}
        />
      </div>
      <div className="max-md:hidden">
        <Segments
          key={chosen}
          label={business.orders.product}
          value={chosen}
          options={options}
          onChange={setChosen}
        />
      </div>
      <VariantGrid
        key={`grid ${chosen}`}
        {...gridOf(product)}
        cells={stock[chosen]!}
        docked
        onSave={async (changes) => changeStock(chosen, changes)}
      />
    </Page>
  );
}
