'use server';

import type { FormResult } from '@/components/ui/form';
import {
  addTaxRate,
  createProduct,
  editProduct,
  editProducts,
  editVariants,
  removeCategory,
  removeTaxRate,
  saveCategory,
  setOptions,
} from '@/lib/shop/catalog';
import { addDiscount, switchDiscount } from '@/lib/shop/discounts';
import { readSetting } from '@/lib/shop/setting';
import { countStock } from '@/lib/shop/stock';
import { calendarOf, instantOf, readDay, addDays } from '@/lib/time';
import { zoneFor } from '../deals/work';
import { FieldProblem, reader, shopAnswer, shopWork, type Reader } from './work';

const STATUS = ['draft', 'active', 'archived'] as const;
type Status = (typeof STATUS)[number];
const statusIn = (text: string): Status => STATUS.find((one) => one === text) ?? 'draft';

/** «کرم، مشکی» or one in each line. */
const listOf = (text: string) =>
  text
    .split(/[,;\u060c\u061b\n]+/)
    .map((one) => one.trim())
    .filter(Boolean);
const optionsIn = (read: Reader) =>
  [0, 1, 2].flatMap((index) => {
    const name = read.text(`option-${index}`);
    const values = listOf(read.text(`values-${index}`));
    if (!name && !values.length) return [];
    if (!name) throw new FieldProblem(`option-${index}`, 'shop.problems.option_name');
    if (!values.length) throw new FieldProblem(`values-${index}`, 'shop.problems.option_values');
    return [{ name, values }];
  });
const aboutIn = (read: Reader) => ({
  name: read.text('name'),
  description: read.text('description'),
  categoryId: read.text('categoryId') || null,
  taxRateId: read.text('taxRateId') || null,
  trackStock: read.has('trackStock'),
  status: statusIn(read.text('status')),
});

export async function newProduct(business: string, data: FormData): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (s) => {
    const { currency } = await readSetting(s);
    const money = (name: string) => read.money(name, currency);
    if (!read.text('name')) throw new FieldProblem('name', 'shop.problems.name');
    const { id } = await createProduct(s, {
      ...aboutIn(read),
      options: optionsIn(read),
      price: money('price'),
      compareAt: read.mayBe('compareAt', money),
      cost: read.mayBe('cost', money),
      sku: read.code('sku'),
      barcode: read.code('barcode'),
    });
    return `/app/products/${id}?done=added`;
  });
}

export async function saveProduct(
  business: string,
  mode: 'about' | 'options' | 'variant',
  data: FormData,
): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (s) => {
    const revision = read.revision();
    const page = `/app/products/${revision.id}?done=saved`;
    if (mode === 'about') {
      if (!read.text('name')) throw new FieldProblem('name', 'shop.problems.name');
      await editProduct(s, { ...revision, ...aboutIn(read) });
      return page;
    }
    if (mode === 'options') {
      await setOptions(s, { ...revision, options: optionsIn(read) });
      return page;
    }
    const { currency } = await readSetting(s);
    const money = (name: string) => read.money(name, currency);
    const variantId = read.text('variantId');
    if (!read.text('sku')) throw new FieldProblem('sku', 'shop.problems.sku');
    await editVariants(s, {
      productId: revision.id,
      changes: [
        {
          variantId,
          sku: read.code('sku')!,
          barcode: read.code('barcode'),
          enabled: read.has('enabled'),
          ...(read.has('price')
            ? { price: money('price'), compareAt: read.mayBe('compareAt', money) }
            : {}),
          ...(read.has('cost') ? { cost: read.mayBe('cost', money) } : {}),
        },
      ],
    });
    return page;
  });
}

export type GridChange = { variantId: string } & (
  { seen: number; stock: number } | { price: bigint }
);
/** What was typed in the grid of a product. The nonce makes a repeat harmless. */
export async function saveGrid(
  business: string,
  input: { productId: string; branchId: string; nonce: string; changes: GridChange[] },
): Promise<string | void> {
  return shopAnswer(business, async (s) => {
    const stock = input.changes.flatMap((one) =>
      'stock' in one ? [{ variantId: one.variantId, seen: one.seen, stock: one.stock }] : [],
    );
    const prices = input.changes.flatMap((one) =>
      'price' in one ? [{ variantId: one.variantId, price: one.price }] : [],
    );
    if (stock.length)
      await countStock(s, { branchId: input.branchId, nonce: input.nonce, items: stock });
    if (prices.length) await editVariants(s, { productId: input.productId, changes: prices });
  });
}

export async function changeProducts(
  business: string,
  input: Parameters<typeof editProducts>[1],
): Promise<string | void> {
  return shopAnswer(business, (s) => editProducts(s, input));
}
/** The price of the chosen products, up or down by some percent. */
export async function changePrices(business: string, data: FormData): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, (s) =>
    editProducts(s, {
      ids: read.many('id'),
      change: {
        what: 'price',
        percent: read.percent('percent') * (read.text('way') === 'down' ? -1 : 1),
      },
    }),
  );
}

export async function changeCategory(
  business: string,
  mode: 'save' | 'remove',
  data: FormData,
): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (s) => {
    if (mode === 'remove') return removeCategory(s, read.revision());
    if (!read.text('name')) throw new FieldProblem('name', 'shop.problems.name');
    await saveCategory(s, {
      ...(read.text('id') ? read.revision() : {}),
      name: read.text('name'),
      parentId: read.text('parentId') || null,
      position: read.mayBe('position', read.count) ?? 0,
    });
    return '/app/products/categories?done=saved';
  });
}

export async function changeTax(
  business: string,
  mode: 'add' | 'remove',
  data: FormData,
): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (s) => {
    if (mode === 'remove') return removeTaxRate(s, read.text('id'));
    if (!read.text('name')) throw new FieldProblem('name', 'shop.problems.name');
    await addTaxRate(s, {
      name: read.text('name'),
      rate: read.percent('rate'),
      included: read.text('included') === 'yes',
    });
    return '/app/settings/shop?done=saved#taxes';
  });
}

export async function changeDiscount(
  business: string,
  mode: 'add' | 'switch',
  data: FormData,
): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (s, t) => {
    if (mode === 'switch')
      return switchDiscount(s, { ...read.revision(), enabled: read.text('enabled') === 'yes' });
    if (!read.text('title')) throw new FieldProblem('title', 'shop.problems.name');
    const { currency } = await readSetting(s);
    const money = (name: string) => read.money(name, currency);
    const zone = await zoneFor(s);
    const day = (name: string) => {
      const found = readDay(read.text(name), calendarOf(t.locale));
      if (!found.ok || !found.day) throw new FieldProblem(name, 'shop.problems.day');
      return found.day;
    };
    const kind = read.text('kind') === 'amount' ? 'amount' : 'percent';
    const starts = read.mayBe('startsAt', day);
    const ends = read.mayBe('endsAt', day);
    await addDiscount(s, {
      title: read.text('title'),
      code: read.code('code'),
      kind,
      value: kind === 'amount' ? money('value') : BigInt(read.percent('value')),
      most: kind === 'percent' ? read.mayBe('most', money) : null,
      minOrder: read.mayBe('minOrder', money),
      uses: read.mayBe('uses', read.count),
      startsAt: starts && instantOf(starts, '00:00', zone),
      // The last day still counts as a whole.
      endsAt: ends && instantOf(addDays(ends, 1), '00:00', zone),
    });
    return '/app/products/discounts?done=saved';
  });
}
