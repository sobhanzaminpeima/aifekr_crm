import { saveCategory } from '@/lib/shop/catalog';
import { listings } from '@/lib/shop/window';
import { setBranchPrice } from '@/lib/shop/branches';
import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { newToken } from '@/lib/accounts/token';
import { proofLine } from '@/lib/resellers/brand';
import { configure, storeBase, verifyStore, savePage, storefront } from '@/lib/shop/store';
import { adjust, checkout, receipt } from '@/lib/shop/web-cart';
import { connect, testDatabase } from '../support/database';
import { newShop } from '../support/shop';
const db = testDatabase(6);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
});
afterAll(async () => {
  await db.close();
  await owner.end();
});
async function fixture(domain = '') {
  const shop = await newShop(db, owner);
  const { as, boss, businessId, branchId } = shop;
  const input = {
    slug: businessId,
    name: 'آوا',
    branchId,
    theme: 'simple' as const,
    intro: '',
    keywords: '',
    enabled: true,
    domain,
    version: 0,
  };
  const store = await as(boss, (s) => configure(s, input));
  const address = { host: domain, slug: domain ? null : store.slug };
  return { ...shop, store, address, input };
}
it('requires independent TXT proof, binds a claim to its tenant and clears proof on change', async () => {
  expect(storeBase('https://shop.aifekr.com')).toBeNull();
  const domain = 's-' + crypto.randomUUID() + '.example.org';
  const a = await fixture(domain);
  const b = await fixture(domain);
  const read = () => a.system((s) => storefront(s, a.address), 'store');
  await expect(read()).rejects.toThrow('not_found');
  await expect(a.as(a.boss, (s) => verifyStore(s, async () => ['wrong']))).rejects.toThrow();
  const prove = (x: typeof a) =>
    x.as(x.boss, (s) =>
      verifyStore(s, async (name) => {
        const line = proofLine(domain, x.store.domainToken!);
        expect(name).toBe(line.name);
        return [line.value];
      }),
    );
  await prove(a);
  expect(await read()).toMatchObject({ name: 'آوا' });
  await expect(prove(b)).rejects.toThrow();
  const seller = await a.member({ role: 'seller' });
  await expect(
    a.as(seller, (s) =>
      savePage(s, {
        slug: 'info',
        title: 'x',
        body: 'x',
        description: '',
        published: true,
        version: 0,
      }),
    ),
  ).rejects.toThrow('access.denied');
  await a.as(a.boss, (s) => configure(s, { ...a.input, version: 1, domain: '' }));
  await expect(read()).rejects.toThrow('not_found');
  await prove(b);
});
it('places only one hold and one test payment under retries, keeping tracking private', async () => {
  vi.stubEnv('CRM_SHOWCASE', 'on');
  try {
    const a = await fixture();
    const { variantId } = await a.goods(1);
    const token = newToken();
    await a.system((s) => adjust(s, a.address, token, variantId, 1, 0), 'store');
    const cart = await a.system((s) => s.tx.cart.findFirstOrThrow());
    const buy = (total = 10000000n) =>
      a.system(
        (s) =>
          checkout(s, a.address, token, {
            version: cart.version,
            route: 'pickup',
            total,
            recipient: { name: 'نمونه', phone: '09121234567' },
          }),
        'store',
      );
    await expect(buy(0n)).rejects.toThrow('shop.price_changed');
    const results = await Promise.all([buy(), buy()]);
    expect(new Set(results.map((x) => x.id)).size).toBe(1);
    expect(results.filter((x) => x.payment)).toHaveLength(1);
    expect(await a.system((s) => s.tx.payment.count())).toBe(1);
    expect(await a.shelf(variantId)).toMatchObject({ held: 1 });
    expect(await a.system((s) => receipt(s, a.address, newToken()), 'store')).toBeNull();
    expect(await a.system((s) => receipt(s, a.address, token), 'store')).toMatchObject({
      status: 'waiting',
    });
  } finally {
    vi.unstubAllEnvs();
  }
});
it('filters Persian names, availability and prices in tomans on the selected branch', async () => {
  const a = await fixture();
  const categoryId = await a.as(a.boss, (s) => saveCategory(s, { name: 'پوشاک' }));
  const { variantId } = await a.goods(1, { categoryId, name: 'کت زنانه' });
  await a.goods(0, { categoryId, name: 'کت کودک' });
  await a.goods(2, { name: 'کت دیگر' });
  await a.as(a.boss, (s) =>
    setBranchPrice(s, { variantId, branchId: a.branchId, price: 2300000n, version: 0 }),
  );
  const listed = (max: string) =>
    a.system(
      (s) =>
        listings(
          s,
          a.branchId,
          'IRR',
          new URLSearchParams({ category: categoryId, stock: 'on', q: 'كت', min: '۲۲۰۰۰۰', max }),
        ),
      'store',
    );
  expect((await listed('۲۳۰۰۰۰')).products).toMatchObject([{ name: 'کت زنانه', price: 2300000n }]);
  expect((await listed('۲۲۹۹۹۹')).products).toHaveLength(0);
});

it('requires a global unique index on just the verified domain', async () => {
  const { rows } = await owner.query(`
    select i.indisunique as unique_index, i.indnkeyatts as keys,
      pg_get_indexdef(i.indexrelid, 1, true) as column_name,
      pg_get_expr(i.indpred, i.indrelid) as predicate
    from pg_index i
    where i.indrelid = 'public."Store"'::regclass
      and i.indexrelid = 'public.store_verified'::regclass`);
  expect(rows).toEqual([
    {
      unique_index: true,
      keys: 1,
      column_name: 'domain',
      predicate: '("domainProvedAt" IS NOT NULL)',
    },
  ]);
});
