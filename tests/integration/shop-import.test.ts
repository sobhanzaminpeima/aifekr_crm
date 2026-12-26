import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { digestOf, type Transactions } from '@/lib/files/customer';
import { privateStore } from '@/lib/files/storage';
import { editVariants, productById, products } from '@/lib/shop/catalog';
import {
  dropProductLines,
  productImport,
  productImportErrors,
  productImportPage,
  requestProductImport,
  saveProductPreview,
} from '@/lib/shop/import';
import { readProductFile } from '@/lib/shop/import-read';
import {
  beginImage,
  matchImages,
  readImage,
  removeImage,
  scanImage,
  sendImagePart,
} from '@/lib/shop/images';
import { labels } from '@/lib/shop/labels';
import { createOrder, placeOrder } from '@/lib/shop/orders';
import { connect, testDatabase } from '../support/database';
import { holding, newShop, type Shop } from '../support/shop';

const db = testDatabase(6);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
});
afterAll(async () => {
  await db.close();
  await owner.end();
});

const FILE = [
  'نام کالا,کد کالا,رنگ,سایز,قیمت (تومان),قیمت خرید (تومان),موجودی,دسته,تصویر',
  'مانتو آوا,AV-1,کرم,۳۸,1000000,600000,4,پوشاک > مانتو,ava.jpg',
  'مانتو آوا,AV-2,کرم,۴۰,1000000,600000,0,پوشاک > مانتو,ava.jpg',
  'مانتو آوا,AV-3,مشکی,۴۰,1100000,,2,پوشاک > مانتو,',
  'روسری ساتن,RS-1,,,420000,,12,روسری,',
  'بدون قیمت,BQ-1,,,,,3,,',
].join('\n');

async function bring(
  shop: Shop,
  text: string,
  rules: { stock?: 'set' | 'keep'; status?: 'active' | 'draft' } = {},
) {
  const { as, boss, system } = shop;
  const preview = await readProductFile(
    { bytes: new TextEncoder().encode(text), format: 'csv' },
    { currency: 'IRR' },
  );
  const { id, version } = await as(boss, (s) =>
    saveProductPreview(s, { stock: 'set', status: 'active', ...rules }, preview),
  );
  const before = await as(boss, (s) => productImport(s, id));
  await as(boss, (s) => requestProductImport(s, { id, version }));
  const page = () => system((s) => productImportPage(s, id), 'worker');
  while (!(await page()));
  // A job that comes twice does nothing more.
  expect(await page()).toBe(true);
  return { id, before, after: await as(boss, (s) => productImport(s, id)) };
}
const catalogue = (shop: Shop) =>
  shop.as(shop.boss, async (s) => {
    const all = [];
    for (const { id } of await products(s)) all.push(await productById(s, id));
    return all
      .flatMap(({ name, category, variants }) =>
        variants.map(({ sku, values, price, cost, onHand }) => ({
          sku,
          name,
          category: category?.name ?? null,
          values,
          price,
          cost,
          onHand,
        })),
      )
      .sort((a, b) => (a.sku < b.sku ? -1 : 1));
  });

it('brings goods in with their sizes, and the same file again changes nothing', async () => {
  const shop = await newShop(db, owner);
  const first = await bring(shop, FILE);
  expect(first.before.rows.map(({ will }) => will)).toEqual(['add', 'add', 'add', 'add', 'refuse']);
  expect(first.after).toMatchObject({ status: 'done', added: 4, changed: 0, skipped: 1 });
  expect(first.after.rows.at(-1)).toMatchObject({
    state: 'refused',
    problems: [{ reason: 'price_missing' }],
  });
  const goods = await catalogue(shop);
  expect(goods).toMatchObject([
    {
      sku: 'AV-1',
      values: ['کرم', '۳۸'],
      price: 10_000_000n,
      cost: 6_000_000n,
      onHand: 4,
      category: 'مانتو',
    },
    { sku: 'AV-2', values: ['کرم', '۴۰'], onHand: 0 },
    { sku: 'AV-3', values: ['مشکی', '۴۰'], price: 11_000_000n, onHand: 2 },
    { sku: 'RS-1', name: 'روسری ساتن', values: [], onHand: 12, category: 'روسری' },
  ]);
  // One product with three variants, not three products.
  expect(await shop.as(shop.boss, (s) => products(s))).toHaveLength(2);

  const second = await bring(shop, FILE);
  expect(second.before.rows.map(({ will }) => will)).toEqual([
    'change',
    'change',
    'change',
    'change',
    'refuse',
  ]);
  expect(second.after).toMatchObject({ added: 0, changed: 0, skipped: 5 });
  expect(await catalogue(shop)).toEqual(goods);
  const { rows } = await shop.system(async ({ tx }) => ({
    rows: await tx.stockMovement.groupBy({ by: ['kind'], _count: true, _sum: { quantity: true } }),
  }));
  expect(rows).toEqual([{ kind: 'receive', _count: 3, _sum: { quantity: 18 } }]);
});

it('updates by the code: the price, one more size, and only the difference of the stock', async () => {
  const shop = await newShop(db, owner);
  await bring(shop, FILE);
  const next = [
    'کد کالا,نام کالا,رنگ,سایز,قیمت (تومان),موجودی',
    'AV-1,مانتو آوا,کرم,۳۸,1200000,3',
    'AV-9,مانتو آوا,سبز,۴۰,1200000,5',
    'RS-1,روسری ابریشم,,,420000,20',
    // These goods are there with another code. Nobody guesses which one is right.
    'AV-7,مانتو آوا,کرم,۴۰,1000000,20',
  ].join('\n');
  const { after } = await bring(shop, next);
  expect(after).toMatchObject({ added: 1, changed: 2, skipped: 1 });
  expect(after.rows.at(-1)).toMatchObject({ problems: [{ reason: 'other_code' }] });
  expect(await catalogue(shop)).toMatchObject([
    { sku: 'AV-1', price: 12_000_000n, cost: 6_000_000n, onHand: 3 },
    { sku: 'AV-2', price: 10_000_000n, onHand: 0 },
    { sku: 'AV-3', onHand: 2 },
    { sku: 'AV-9', name: 'مانتو آوا', values: ['سبز', '۴۰'], onHand: 5 },
    { sku: 'RS-1', name: 'روسری ابریشم', onHand: 20 },
  ]);
  const { after: kept } = await bring(shop, next.replace(',3\n', ',99\n'), { stock: 'keep' });
  expect(kept).toMatchObject({ added: 0, changed: 0 });
  expect((await catalogue(shop))[0]).toMatchObject({ onHand: 3 });
});

it('does not double goods without a code, and keeps what was sold in between out of the count', async () => {
  const shop = await newShop(db, owner);
  const { as, boss, shelf, customer } = shop;
  const text = 'نام,قیمت (تومان),موجودی\nکیف,500000,10\nکمربند,200000,6';
  await bring(shop, text);
  await bring(shop, text);
  const goods = await as(boss, (s) => products(s));
  expect(goods.map(({ name, free }) => [name, free]).sort()).toEqual([
    ['کمربند', 6],
    ['کیف', 10],
  ]);
  const bag = goods.find(({ name }) => name === 'کیف')!;
  const { variants } = await as(boss, (s) => productById(s, bag.id));
  const variantId = variants[0]!.id;
  const { id: contactId } = await customer();
  const order = await as(boss, (s) =>
    createOrder(s, { contactId, lines: [{ variantId, quantity: 4 }], place: false }),
  );
  await as(boss, (s) => placeOrder(s, { id: order.id, version: order.version }));
  // Held pieces still stand on the shelf: a count of ten changes nothing.
  await bring(shop, text);
  expect(await shelf(variantId)).toEqual(holding(10, 4));
});

it('imports many pages, and works with the rights of whoever has started it', async () => {
  const shop = await newShop(db, owner);
  const { as, boss, system, member } = shop;
  const many = [
    'نام,کد,قیمت (تومان),موجودی',
    ...Array.from({ length: 450 }, (_, i) => `کالا ${i},C-${i},${1000 + i},1`),
  ].join('\n');
  const { after } = await bring(shop, many);
  expect(after).toMatchObject({ total: 450, added: 450, version: 5 });
  const seller = await member({ role: 'seller' });
  const preview = await readProductFile(
    { bytes: new TextEncoder().encode(many), format: 'csv' },
    { currency: 'IRR' },
  );
  const rules = { stock: 'set', status: 'active' } as const;
  await expect(as(seller, (s) => saveProductPreview(s, rules, preview))).rejects.toThrow(
    'access.denied',
  );
  const manager = await member({ role: 'manager' });
  const { id, version } = await as(boss, (s) => saveProductPreview(s, rules, preview));
  // A batch belongs to its person.
  await expect(as(manager, (s) => productImport(s, id))).rejects.toThrow('not_found');
  await expect(as(boss, (s) => productImportPage(s, id))).rejects.toThrow('access.denied');
  await as(boss, (s) => requestProductImport(s, { id, version }));
  await expect(as(boss, (s) => requestProductImport(s, { id, version }))).rejects.toThrow(
    'crm.conflict',
  );
  expect((await as(boss, (s) => productImportErrors(s, id))).lines).toEqual([]);
  expect(await system((s) => dropProductLines(s), 'worker')).toBe(0);
});

it('keeps pictures locked, finds their goods, and gives out only clean ones', async () => {
  const shop = await newShop(db, owner);
  const { as, boss, member, businessId } = shop;
  const { id: importId } = await bring(shop, FILE);
  const found = await as(boss, (s) =>
    matchImages(s, {
      importId,
      names: ['AVA.JPG', 'rs-1 (2).png', 'x.jpg', 'AV-3.pdf', 'av-3.webp'],
    }),
  );
  expect(found.map(({ product }) => product)).toEqual([
    'مانتو آوا',
    'روسری ساتن',
    null,
    null,
    'مانتو آوا',
  ]);
  const run: Transactions = (fn) => as(boss, fn);
  const seller = await member({ role: 'seller' });
  const store = privateStore();
  const bytes = Buffer.from('ffd8ffe000104a46494600', 'hex');
  const about = {
    productId: found[0]!.productId!,
    name: 'ava.jpg',
    size: bytes.length,
    digest: digestOf(bytes),
  };
  try {
    await store.ensureLocal();
    await expect(as(seller, (s) => beginImage(s, about))).rejects.toThrow('access.denied');
    const { id } = await as(boss, (s) => beginImage(s, about));
    expect((await as(boss, (s) => beginImage(s, about))).id).toBe(id);
    await sendImagePart(run, store, { id, offset: 0, part: bytes });
    expect(await scanImage(run, store, id)).toBe('locked');
    await expect(readImage(run, store, id)).rejects.toThrow('not_found');
    expect(await scanImage(run, store, id, async () => 'clean')).toBe('clean');
    expect((await readImage(run, store, id)).bytes.length).toBe(bytes.length);
    await as(boss, (s) => removeImage(s, id));
    await expect(readImage(run, store, id)).rejects.toThrow('not_found');
    await store.discard(`${businessId}/product-${id}/approved`);

    const fake = Buffer.from('<svg onload=alert(1)>');
    const bad = await as(boss, (s) =>
      beginImage(s, { ...about, digest: digestOf(fake), size: fake.length }),
    );
    await sendImagePart(run, store, { id: bad.id, offset: 0, part: fake });
    expect(await scanImage(run, store, bad.id, async () => 'clean')).toBe('blocked');
  } finally {
    store.close();
  }
});

it('makes labels with a code that a scanner reads', async () => {
  const shop = await newShop(db, owner);
  const { as, boss, member } = shop;
  const one = await shop.goods(0, { sku: 'K-1' });
  await as(boss, (s) =>
    editVariants(s, {
      productId: one.id,
      changes: [{ variantId: one.variantId, barcode: '4006381333931' }],
    }),
  );
  const made = await as(boss, (s) => labels(s, [{ variantId: one.variantId, copies: 3 }]));
  expect(made).toHaveLength(3);
  expect(made[0]).toMatchObject({ code: '4006381333931', width: 95 + 22, title: 'مانتو آوا' });
  await expect(
    as(boss, (s) =>
      labels(
        s,
        Array.from({ length: 4 }, () => ({ variantId: one.variantId, copies: 100 })),
      ),
    ),
  ).rejects.toThrow('shop.too_many');
  const stranger = await member({ role: 'custom', customActions: ['customer.view'] });
  await expect(
    as(stranger, (s) => labels(s, [{ variantId: one.variantId, copies: 1 }])),
  ).rejects.toThrow('access.denied');
});

it('never makes up a code that the file gives to another row', async () => {
  const shop = await newShop(db, owner);
  const { after } = await bring(
    shop,
    [
      'نام کالا,کد کالا,رنگ,قیمت (تومان),موجودی',
      'شال نخی,M-1,قرمز,100000,1',
      'شال نخی,,آبی,100000,2',
      'شال نخی,M-2,سبز,100000,3',
    ].join('\n'),
  );
  expect(after).toMatchObject({ status: 'done', added: 3, skipped: 0 });
  const goods = await catalogue(shop);
  expect(goods.find(({ sku }) => sku === 'M-2')).toMatchObject({ values: ['سبز'], onHand: 3 });
  expect(goods.find(({ values }) => values[0] === 'آبی')).toMatchObject({ onHand: 2 });
});
