import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { switchModule } from '@/lib/business/modules';
import {
  addTaxRate,
  categories,
  createProduct,
  editProduct,
  editProducts,
  editVariants,
  productById,
  products,
  removeCategory,
  removeTaxRate,
  saveCategory,
  setOptions,
} from '@/lib/shop/catalog';
import { readSetting, saveSetting } from '@/lib/shop/setting';
import { countStock, movements } from '@/lib/shop/stock';
import { connect, testDatabase } from '../support/database';
import { holding, newShop } from '../support/shop';

const db = testDatabase(6);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
});
afterAll(async () => {
  await db.close();
  await owner.end();
});

const colours = [
  { name: 'رنگ', values: ['کرم', 'مشکی'] },
  { name: 'اندازه', values: ['۳۸', '۴۰', '۴۲'] },
];

describe('products and their variants', () => {
  it('makes every combination once, each with its own code', async () => {
    const { as, boss, goods } = await newShop(db, owner);
    const { id, variants } = await goods(0, { options: colours, sku: 'ava' });
    expect(variants.map(({ values, sku }) => [values.join(' '), sku])).toEqual([
      ['کرم ۳۸', 'AVA-1'],
      ['کرم ۴۰', 'AVA-2'],
      ['کرم ۴۲', 'AVA-3'],
      ['مشکی ۳۸', 'AVA-4'],
      ['مشکی ۴۰', 'AVA-5'],
      ['مشکی ۴۲', 'AVA-6'],
    ]);
    await expect(
      as(boss, (s) => createProduct(s, { name: 'دیگر', price: 0n, sku: 'AVA-3' })),
    ).rejects.toThrow('shop.code_taken');
    // The same colour written in two ways, and more variants than anybody can read.
    for (const options of [
      [{ name: 'رنگ', values: ['کرم', 'كرم'] }],
      [
        { name: 'الف', values: Array.from({ length: 40 }, (_, i) => `a${i}`) },
        { name: 'ب', values: Array.from({ length: 7 }, (_, i) => `b${i}`) },
      ],
    ])
      await expect(
        as(boss, (s) => createProduct(s, { name: 'بد', price: 0n, options })),
      ).rejects.toThrow();
    const [row] = await as(boss, (s) => products(s, { q: 'اوا' }));
    expect(row).toMatchObject({ id, variants: 6, free: 0, missing: 6, low: 10_000_000n });
    expect(await as(boss, (s) => products(s, { q: 'ava-2' }))).toHaveLength(1);
    for (const q of ['%', '_', 'AVA_', 'ava-7'])
      expect(await as(boss, (s) => products(s, { q })), q).toHaveLength(0);
  });

  it('keeps price, code and stock when an option gets more values, and switches off what goes', async () => {
    const { as, boss, goods, shelf } = await newShop(db, owner);
    const { id, variants } = await goods(5, { options: colours, sku: 'AVA' });
    const [first] = variants;
    await as(boss, (s) =>
      editVariants(s, { productId: id, changes: [{ variantId: first!.id, price: 12_000_000n }] }),
    );
    const version = async () => (await as(boss, (s) => productById(s, id))).version;
    const [colour, size] = colours as [(typeof colours)[0], (typeof colours)[0]];
    const old = await version();
    await as(boss, async (s) =>
      setOptions(s, {
        id,
        version: old,
        options: [{ ...colour, values: ['کرم', 'سبز'] }, size],
      }),
    );
    await expect(as(boss, (s) => setOptions(s, { id, version: old, options: [] }))).rejects.toThrow(
      'crm.conflict',
    );
    const now = await as(boss, (s) => productById(s, id));
    const on = now.variants.filter((one) => one.enabled);
    expect(on.map((one) => [one.values[0], one.sku, one.onHand])).toEqual([
      ['کرم', 'AVA-1', 5],
      ['کرم', 'AVA-2', 5],
      ['کرم', 'AVA-3', 5],
      ['سبز', 'AVA-7', 0],
      ['سبز', 'AVA-8', 0],
      ['سبز', 'AVA-9', 0],
    ]);
    expect(on[0]!.price).toBe(12_000_000n);
    expect(now.variants.filter((one) => !one.enabled)).toHaveLength(3);
    // And back: the black ones are the same rows as before, with their stock.
    await as(boss, async (s) => setOptions(s, { id, version: now.version, options: colours }));
    const back = await as(boss, (s) => productById(s, id));
    expect(back.variants.filter((one) => one.enabled).map((one) => one.sku)).toEqual(
      variants.map((one) => one.sku),
    );
    expect(await shelf(variants[5]!.id)).toEqual(holding(5));
  });

  it('refuses parts of a toman, a crossed-out price that is lower, and a code of somebody else', async () => {
    const { as, boss, goods } = await newShop(db, owner);
    const { id, variantId } = await goods(0, { sku: 'ONE' });
    const other = await goods(0, { sku: 'TWO' });
    const change = (more: object) =>
      as(boss, (s) => editVariants(s, { productId: id, changes: [{ variantId, ...more }] }));
    await expect(change({ price: 10_000_005n })).rejects.toThrow('shop.amount');
    await expect(change({ price: -10n })).rejects.toThrow();
    await expect(change({ compareAt: 9_000_000n })).rejects.toThrow('shop.compare_price');
    await expect(change({ sku: 'two' })).rejects.toThrow('shop.code_taken');
    await expect(
      as(boss, (s) =>
        editVariants(s, { productId: id, changes: [{ variantId: other.variantId, price: 0n }] }),
      ),
    ).rejects.toThrow('not_found');
    await change({ compareAt: 11_000_000n });
    await change({ price: 11_000_000n });
    const { variants } = await as(boss, (s) => productById(s, id));
    expect(variants[0]).toMatchObject({ price: 11_000_000n, compareAt: null });
  });

  it('changes many products at once, rounded to whole tomans', async () => {
    const { as, boss, goods } = await newShop(db, owner);
    const a = await goods(0, { price: 1_230n });
    const b = await goods(0, { price: 999_990n, compareAt: 1_000_000n });
    const ids = [a.id, b.id];
    await as(boss, (s) => editProducts(s, { ids, change: { what: 'price', percent: 1_250 } }));
    const read = async (id: string) =>
      (await as(boss, (s) => productById(s, id))).variants.map((v) => [v.price, v.compareAt])[0];
    // 1230 × 1.125 = 1383.75 → 1380; 999,990 × 1.125 = 1,124,988.75 → 1,124,990
    expect([await read(a.id), await read(b.id)]).toEqual([
      [1_380n, null],
      [1_124_990n, null],
    ]);
    await as(boss, (s) => editProducts(s, { ids, change: { what: 'status', status: 'archived' } }));
    expect(await as(boss, (s) => products(s))).toEqual([]);
    expect(await as(boss, (s) => products(s, { status: 'archived' }))).toHaveLength(2);
    await expect(
      as(boss, (s) =>
        editProducts(s, {
          ids: [a.id, crypto.randomUUID()],
          change: { what: 'status', status: 'active' },
        }),
      ),
    ).rejects.toThrow('not_found');
  });

  it('has two levels of categories, and tax rates that are replaced and not changed', async () => {
    const { as, boss, goods } = await newShop(db, owner);
    const top = await as(boss, (s) => saveCategory(s, { name: 'لباس' }));
    const sub = await as(boss, (s) => saveCategory(s, { name: 'مانتو', parentId: top }));
    await expect(
      as(boss, (s) => saveCategory(s, { name: 'مانتو', parentId: top })),
    ).rejects.toThrow('shop.name_taken');
    await expect(
      as(boss, (s) => saveCategory(s, { name: 'بهاره', parentId: sub })),
    ).rejects.toThrow('shop.category_depth');
    await expect(
      as(boss, (s) => saveCategory(s, { id: top, version: 1, name: 'لباس', parentId: top })),
    ).rejects.toThrow('shop.category_depth');
    const { id } = await goods(0, { categoryId: sub });
    await expect(as(boss, (s) => removeCategory(s, { id: top, version: 1 }))).rejects.toThrow(
      'shop.category_full',
    );
    await as(boss, (s) => removeCategory(s, { id: sub, version: 1 }));
    expect(await as(boss, categories)).toHaveLength(1);
    expect((await as(boss, (s) => productById(s, id))).category).toBeNull();
    const tax = await as(boss, (s) =>
      addTaxRate(s, { name: 'ارزش افزوده', rate: 1_000, included: true }),
    );
    const taxed = await goods(0, { taxRateId: tax });
    await expect(as(boss, (s) => removeTaxRate(s, tax))).rejects.toThrow('shop.tax_used');
    await as(boss, (s) =>
      editProduct(s, { id: taxed.id, version: 1, name: 'مانتو', taxRateId: null }),
    );
    await as(boss, (s) => removeTaxRate(s, tax));
    await expect(goods(0, { taxRateId: tax })).rejects.toThrow('not_found');
  });
});

describe('the stock', () => {
  it('counts one press of the button once, and what was sold meanwhile stays sold', async () => {
    const { as, boss, goods, shelf } = await newShop(db, owner);
    const { id, variantId } = await goods(10, { cost: 4_000_000n });
    const nonce = crypto.randomUUID();
    const press = () =>
      as(boss, (s) => countStock(s, { nonce, items: [{ variantId, seen: 10, stock: 13 }] }));
    const done = await Promise.all([press(), press(), press()]);
    expect(done.toSorted()).toEqual([0, 0, 1]);
    expect(await shelf(variantId)).toEqual(holding(13));
    // Another person counted 9 when there were 10 on the paper.
    await as(boss, (s) =>
      countStock(s, {
        nonce: crypto.randomUUID(),
        note: 'شمارش',
        items: [{ variantId, seen: 10, stock: 9 }],
      }),
    );
    expect(await shelf(variantId)).toEqual(holding(12));
    await expect(
      as(boss, (s) =>
        countStock(s, {
          nonce: crypto.randomUUID(),
          items: [{ variantId, seen: 20, stock: 0 }],
        }),
      ),
    ).rejects.toThrow('shop.sold_out');
    const all = await as(boss, (s) => movements(s, id));
    expect(all.map((one) => [one.kind, one.quantity, one.onHand])).toEqual([
      ['count', -1, 12],
      ['receive', 3, 13],
      ['receive', 10, 10],
    ]);
  });

  it('knows the average cost of what lies there', async () => {
    const { as, boss, goods } = await newShop(db, owner);
    const { id, variantId } = await goods(10, { cost: 1_000n });
    await as(boss, (s) =>
      countStock(s, {
        nonce: crypto.randomUUID(),
        items: [{ variantId, seen: 10, stock: 30, unitCost: 4_000n }],
      }),
    );
    const { variants } = await as(boss, (s) => productById(s, id));
    expect(variants[0]).toMatchObject({ onHand: 30, averageCost: 3_000n });
  });

  it('does not let anybody rewrite the ledger', async () => {
    const { system, goods } = await newShop(db, owner);
    const { variantId } = await goods(1);
    for (const change of [
      (s: Parameters<Parameters<typeof system>[0]>[0]) =>
        s.tx
          .$executeRaw`update "StockMovement" set "quantity" = 5 where "variantId" = ${variantId}::uuid`,
      (s: Parameters<Parameters<typeof system>[0]>[0]) =>
        s.tx.$executeRaw`delete from "StockMovement" where "variantId" = ${variantId}::uuid`,
    ])
      await expect(system(change)).rejects.toThrow();
  });
});

describe('who may do what', () => {
  it('asks for the right of each part, and hides the cost', async () => {
    const { as, boss, goods, member } = await newShop(db, owner);
    const { id, variantId } = await goods(3, { cost: 4_000_000n });
    const keeper = await member({
      role: 'custom',
      customActions: ['product.view', 'stock.view', 'stock.edit'],
    });
    const editor = await member({
      role: 'custom',
      customActions: ['product.view', 'product.edit'],
    });
    const reader = await member({ role: 'custom', customActions: ['order.view'] });
    const price = { productId: id, changes: [{ variantId, price: 20_000_000n }] };
    const codes = { productId: id, changes: [{ variantId, enabled: false }] };
    const stock = { nonce: crypto.randomUUID(), items: [{ variantId, seen: 3, stock: 4 }] };
    await as(keeper, (s) => countStock(s, stock));
    await as(editor, (s) => editVariants(s, codes));
    for (const attempt of [
      () => as(keeper, (s) => editVariants(s, codes)),
      () => as(keeper, (s) => editVariants(s, price)),
      () => as(editor, (s) => editVariants(s, price)),
      () => as(editor, (s) => createProduct(s, { name: 'نو', price: 0n })),
      () => as(editor, (s) => countStock(s, { ...stock, nonce: crypto.randomUUID() })),
      () => as(editor, (s) => movements(s, id)),
      () =>
        as(editor, (s) => editProducts(s, { ids: [id], change: { what: 'price', percent: 1 } })),
      () => as(reader, (s) => products(s)),
      () => as(reader, (s) => productById(s, id)),
    ])
      await expect(attempt()).rejects.toThrow('access.denied');
    const cost = async (who: string) =>
      (await as(who, (s) => productById(s, id))).variants.map((v) => [v.cost, v.averageCost])[0];
    expect(await cost(keeper)).toEqual([4_000_000n, 4_000_000n]);
    expect(await cost(editor)).toEqual([null, null]);
    expect(await cost(boss)).toEqual([4_000_000n, 4_000_000n]);
  });

  it('is gone for everybody while the module is off, and whole again after', async () => {
    const { as, boss, goods } = await newShop(db, owner);
    const { id } = await goods(1);
    await as(boss, (s) => switchModule(s, { module: 'shop', isOn: false }));
    await expect(as(boss, (s) => productById(s, id))).rejects.toThrow('module.off');
    await expect(goods(0)).rejects.toThrow('module.off');
    await as(boss, (s) => switchModule(s, { module: 'shop', isOn: true }));
    expect((await as(boss, (s) => productById(s, id))).variants[0]!.onHand).toBe(1);
  });

  it('never shows or changes the goods of another business', async () => {
    const [mine, other] = [await newShop(db, owner), await newShop(db, owner)];
    const { id, variantId } = await other.goods(1);
    await expect(mine.as(mine.boss, (s) => productById(s, id))).rejects.toThrow('not_found');
    await expect(
      mine.as(mine.boss, (s) =>
        countStock(s, {
          nonce: crypto.randomUUID(),
          items: [{ variantId, seen: 1, stock: 0 }],
        }),
      ),
    ).rejects.toThrow('not_found');
  });

  it('saves settings of the shop only as somebody has seen them', async () => {
    const { as, boss } = await newShop(db, owner);
    const { currency, version, holdMinutes } = await as(boss, readSetting);
    expect({ currency, holdMinutes }).toEqual({ currency: 'IRR', holdMinutes: 30 });
    const next = {
      version,
      holdMinutes: 60,
      shippingFee: 500_000n,
      freeShippingFrom: 20_000_000n,
      handLimit: 1_500,
      lowStock: 5,
      greeting: '',
    };
    await as(boss, (s) => saveSetting(s, next));
    await expect(as(boss, (s) => saveSetting(s, next))).rejects.toThrow('crm.conflict');
    await expect(
      as(boss, (s) => saveSetting(s, { ...next, version: version + 1, shippingFee: 7n })),
    ).rejects.toThrow('shop.amount');
  });
});
