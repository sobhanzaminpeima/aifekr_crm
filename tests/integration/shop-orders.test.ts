import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { TenantScope } from '@/lib/db';
import { lockBusiness } from '@/lib/business/lock';
import { giveRecords } from '@/lib/staff/transfer';
import { addTaxRate, editVariants } from '@/lib/shop/catalog';
import { addDiscount, switchDiscount } from '@/lib/shop/discounts';
import {
  cancelOrder,
  confirmOrder,
  copyOrder,
  createOrder,
  deliverOrder,
  editDelivery,
  editDraft,
  expireOrder,
  insertOrder,
  lockOrder,
  orderById,
  orders,
  placeCore,
  placeOrder,
  sendOrder,
  sweepExpired,
} from '@/lib/shop/orders';
import { quote } from '@/lib/shop/quote';
import { recordRefund, returnGoods } from '@/lib/shop/returns';
import { recordPayment } from '@/lib/shop/payments';
import { readSetting, saveSetting } from '@/lib/shop/setting';
import { connect, testDatabase } from '../support/database';
import { inBusiness } from '../support/members';
import { holding, newShop, type Shop } from '../support/shop';

const db = testDatabase(20);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
});
afterAll(async () => {
  await db.close();
  await owner.end();
});

const to = { name: 'خریدار', phone: null, address: 'تهران', postalCode: null, note: '' };
/** As a buyer in a chat does it: a draft from what is wanted, and at once a promise with an end. */
async function buy(shop: Shop, scope: TenantScope, variantId: string, minutes = 30) {
  await lockBusiness(scope);
  await sweepExpired(scope, [variantId]);
  const found = await quote(scope, [{ variantId, quantity: 1 }]);
  const { branchId, boss } = shop;
  const draft = await insertOrder(
    scope,
    { channel: 'telegram', branchId, ownerId: boss, contactId: null },
    to,
    found,
  );
  return placeCore(scope, draft, minutes);
}
const read = (shop: Shop, id: string, by = shop.boss) => shop.as(by, (s) => orderById(s, id));
const version = async (shop: Shop, id: string) => ({
  id,
  version: (await shop.system(({ tx }) => tx.order.findUniqueOrThrow({ where: { id } }))).version,
});
/** The time to pay was over a minute ago. */
const outOfTime = (shop: Shop, id: string) =>
  inBusiness(owner, shop.businessId, () =>
    owner.query(`update "Order" set "holdUntil" = now() - interval '1 minute' where "id" = $1`, [
      id,
    ]),
  );
async function sentOrder(shop: Shop, variantId: string, quantity: number, more = {}) {
  const contactId = (await shop.customer()).id;
  const { id } = await shop.as(shop.boss, (s) =>
    createOrder(s, { contactId, lines: [{ variantId, quantity }], place: true, ...more }),
  );
  await shop.as(shop.boss, async (s) => confirmOrder(s, { id, version: 2 }));
  await shop.as(shop.boss, async (s) => sendOrder(s, { id, version: 3, shipmentCode: 'ab-12' }));
  return id;
}

describe('the last piece', () => {
  it('of fifty buyers at the same moment exactly one gets it', async () => {
    const shop = await newShop(db, owner);
    const { variantId } = await shop.goods(1);
    const all = await Promise.allSettled(
      Array.from({ length: 50 }, () => shop.system((s) => buy(shop, s, variantId))),
    );
    const refused = all.flatMap((one) => (one.status === 'rejected' ? [String(one.reason)] : []));
    expect(all.filter((one) => one.status === 'fulfilled')).toHaveLength(1);
    expect(new Set(refused)).toEqual(new Set(['AppError: shop.sold_out']));
    expect(await shop.shelf(variantId)).toEqual(holding(1, 1));
    // Whoever did not get it left nothing behind.
    expect(await shop.system(({ tx }) => tx.order.count())).toBe(1);
  }, 60_000);

  it('is decided by the stock itself, also without the lock of the business', async () => {
    const shop = await newShop(db, owner);
    const { variantId } = await shop.goods(1);
    const drafts: string[] = [];
    for (let i = 0; i < 20; i++)
      drafts.push(
        await shop.system(async (s) => {
          const found = await quote(s, [{ variantId, quantity: 1 }]);
          const source = {
            channel: 'telegram' as const,
            branchId: shop.branchId,
            ownerId: shop.boss,
            contactId: null,
          };
          return (await insertOrder(s, source, to, found)).id;
        }),
      );
    const all = await Promise.allSettled(
      drafts.map((id) => shop.system(async (s) => placeCore(s, await lockOrder(s, id), 30))),
    );
    expect(all.filter((one) => one.status === 'fulfilled')).toHaveLength(1);
    expect(await shop.shelf(variantId)).toEqual(holding(1, 1));
  }, 60_000);

  it('goes back once when the time is over, however often it is said', async () => {
    const shop = await newShop(db, owner);
    const { variantId } = await shop.goods(1);
    const { id } = await shop.system((s) => buy(shop, s, variantId));
    // Not yet.
    expect(await shop.system((s) => expireOrder(s, id))).toBe(false);
    await outOfTime(shop, id);
    const said = await Promise.all(
      Array.from({ length: 10 }, () => shop.system((s) => expireOrder(s, id))),
    );
    expect(said.filter(Boolean)).toHaveLength(1);
    expect(await shop.shelf(variantId)).toEqual(holding(1, 0));
    expect(await read(shop, id)).toMatchObject({ status: 'cancelled', cancelReason: 'expired' });
  });

  it('is free for the next buyer after the time, also while the worker stands still', async () => {
    const shop = await newShop(db, owner);
    const { variantId } = await shop.goods(1);
    const { id } = await shop.system((s) => buy(shop, s, variantId));
    await expect(shop.system((s) => buy(shop, s, variantId))).rejects.toThrow('shop.sold_out');
    await outOfTime(shop, id);
    const next = await shop.system((s) => buy(shop, s, variantId));
    expect(await shop.shelf(variantId)).toEqual(holding(1, 1));
    expect((await read(shop, id)).status).toBe('cancelled');
    expect((await read(shop, next.id)).status).toBe('waiting');
  });
});

describe('the way of an order', () => {
  it('holds, sells, sends, delivers; each step once', async () => {
    const shop = await newShop(db, owner);
    const { as, boss, customer } = shop;
    const { variantId } = await shop.goods(5, { cost: 6_000_000n });
    const contactId = (await customer()).id;
    const { id } = await as(boss, (s) =>
      createOrder(s, { contactId, lines: [{ variantId, quantity: 2 }] }),
    );
    expect(await shop.shelf(variantId)).toEqual(holding(5));
    expect(await as(boss, (s) => placeOrder(s, { id, version: 1 }))).toEqual({ changed: false });
    expect(await shop.shelf(variantId)).toEqual(holding(5, 2));
    const twice = await Promise.allSettled(
      [1, 2, 3].map(() => as(boss, (s) => confirmOrder(s, { id, version: 2 }))),
    );
    expect(twice.filter((one) => one.status === 'fulfilled')).toHaveLength(1);
    expect(await shop.shelf(variantId)).toEqual(holding(3));
    await expect(as(boss, (s) => deliverOrder(s, { id, version: 3 }))).rejects.toThrow(
      'crm.conflict',
    );
    await as(boss, (s) => sendOrder(s, { id, version: 3, shipmentCode: 'ab-12' }));
    await as(boss, (s) => deliverOrder(s, { id, version: 4 }));
    const order = await read(shop, id);
    expect(order).toMatchObject({ status: 'delivered', number: 1001, shipmentCode: 'AB-12' });
    expect(order.lines[0]).toMatchObject({ unitCost: 6_000_000n, total: 20_000_000n });
    expect(order.events.map((one) => one.kind).toReversed()).toEqual([
      'created',
      'placed',
      'confirmed',
      'sent',
      'delivered',
    ]);
    // What was sent is not cancelled. It comes back as a return.
    await expect(
      as(boss, (s) => cancelOrder(s, { id, version: 5, reason: 'دیر' })),
    ).rejects.toThrow('crm.conflict');
  });

  it('puts the goods back once when it is cancelled, before and after the sale', async () => {
    const shop = await newShop(db, owner);
    const { as, boss, customer } = shop;
    const { variantId } = await shop.goods(5, { cost: 6_000_000n });
    const contactId = (await customer()).id;
    const make = () =>
      as(boss, (s) =>
        createOrder(s, { contactId, lines: [{ variantId, quantity: 2 }], place: true }),
      );
    const [held, sold] = [await make(), await make()];
    await as(boss, (s) => confirmOrder(s, { id: sold.id, version: 2 }));
    expect(await shop.shelf(variantId)).toEqual(holding(3, 2));
    for (const [id, version] of [
      [held.id, 2],
      [sold.id, 3],
    ] as const) {
      const all = await Promise.allSettled(
        [1, 2, 3, 4].map(() =>
          as(boss, (s) => cancelOrder(s, { id, version, reason: 'منصرف شد' })),
        ),
      );
      expect(all.filter((one) => one.status === 'fulfilled')).toHaveLength(1);
    }
    expect(await shop.shelf(variantId)).toEqual(holding(5));
  });

  it('takes returned goods back once, never more than were sold, with their share of the discount', async () => {
    const shop = await newShop(db, owner);
    const { as, boss } = shop;
    const { variantId } = await shop.goods(5, { cost: 6_000_000n });
    await as(boss, (s) =>
      addDiscount(s, { title: 'ده درصد', code: null, kind: 'percent', value: 1_000n }),
    );
    const id = await sentOrder(shop, variantId, 3);
    const before = await read(shop, id);
    const lineId = before.lines[0]!.id;
    const give = (nonce: string, quantity: number, v: number, restock = true) =>
      as(boss, (s) =>
        returnGoods(s, {
          id,
          version: v,
          nonce,
          reason: 'اندازه نبود',
          restock,
          lines: [{ lineId, quantity }],
        }),
      );
    const nonce = crypto.randomUUID();
    const same = await Promise.all([1, 2, 3].map(() => give(nonce, 1, before.version)));
    expect(new Set(same).size).toBe(1);
    expect(await shop.shelf(variantId)).toEqual(holding(3));
    await expect(give(crypto.randomUUID(), 3, before.version + 1)).rejects.toThrow('shop.too_many');
    // Broken ones are worth their money to the buyer, but nobody can sell them again.
    await give(crypto.randomUUID(), 2, before.version + 1, false);
    expect(await shop.shelf(variantId)).toEqual(holding(3));
    const after = await read(shop, id);
    expect(after.returned).toBe(before.lines[0]!.total);
    expect(after.returned).toBe(27_000_000n);
    expect(after.lines[0]!.returned).toBe(3);
  });

  it('writes down refunds up to what was paid, and never one twice', async () => {
    const shop = await newShop(db, owner);
    const { as, boss } = shop;
    const { variantId } = await shop.goods(2);
    const id = await sentOrder(shop, variantId, 1);
    const pay = (amount: bigint, nonce: string, v: number) =>
      as(boss, (s) =>
        recordPayment(s, { id, version: v, nonce, amount, method: 'card', receipt: '12' }),
      );
    await expect(pay(10_000_010n, crypto.randomUUID(), 4)).rejects.toThrow('shop.paid_too_much');
    const nonce = crypto.randomUUID();
    expect(new Set(await Promise.all([1, 2].map(() => pay(4_000_000n, nonce, 4)))).size).toBe(1);
    await pay(6_000_000n, crypto.randomUUID(), 5);
    const back = (amount: bigint, key: string, v: number) =>
      as(boss, (s) =>
        recordRefund(s, { id, version: v, nonce: key, amount, method: 'transfer', note: 'برگشت' }),
      );
    const key = crypto.randomUUID();
    expect(new Set(await Promise.all([1, 2].map(() => back(7_000_000n, key, 6)))).size).toBe(1);
    await expect(back(4_000_000n, crypto.randomUUID(), 7)).rejects.toThrow('shop.refund_too_much');
    expect(await read(shop, id)).toMatchObject({ paid: 10_000_000n, refunded: 7_000_000n });
  });
});

describe('prices and discounts', () => {
  it('tells of a new price before a draft becomes an order', async () => {
    const shop = await newShop(db, owner);
    const { as, boss } = shop;
    const { id: productId, variantId } = await shop.goods(5);
    const contactId = (await shop.customer()).id;
    const { id } = await as(boss, (s) =>
      createOrder(s, { contactId, lines: [{ variantId, quantity: 1 }] }),
    );
    await as(boss, (s) =>
      editVariants(s, { productId, changes: [{ variantId, price: 11_000_000n }] }),
    );
    expect(await as(boss, (s) => placeOrder(s, { id, version: 1 }))).toEqual({ changed: true });
    expect(await read(shop, id)).toMatchObject({ status: 'draft', total: 11_000_000n });
    expect(await as(boss, (s) => placeOrder(s, { id, version: 2 }))).toEqual({ changed: false });
    // From now on the price of this order stays.
    await as(boss, (s) =>
      editVariants(s, { productId, changes: [{ variantId, price: 50_000_000n }] }),
    );
    await as(boss, (s) => confirmOrder(s, { id, version: 3 }));
    expect((await read(shop, id)).total).toBe(11_000_000n);
    await expect(
      as(boss, (s) =>
        createOrder(s, { contactId, lines: [{ variantId, quantity: 1 }], total: 11_000_000n }),
      ),
    ).rejects.toThrow('shop.price_changed');
  });

  it('counts in the order goods, discount, tax, delivery', async () => {
    const shop = await newShop(db, owner);
    const { as, boss } = shop;
    const tax = await as(boss, (s) =>
      addTaxRate(s, { name: 'مالیات', rate: 1_000, included: false }),
    );
    const { variantId } = await shop.goods(9, { price: 1_000_000n, taxRateId: tax });
    const { version: v } = await as(boss, readSetting);
    await as(boss, (s) =>
      saveSetting(s, {
        version: v,
        holdMinutes: 30,
        shippingFee: 300_000n,
        freeShippingFrom: 5_000_000n,
        handLimit: 1_000,
        lowStock: 3,
        greeting: '',
      }),
    );
    await as(boss, (s) =>
      addDiscount(s, {
        title: 'بهار',
        code: 'bahar',
        kind: 'percent',
        value: 2_000n,
        most: 500_000n,
        minOrder: 2_000_000n,
      }),
    );
    const contactId = (await shop.customer()).id;
    const make = (quantity: number, code: string | null) =>
      as(boss, async (s) => {
        const { id } = await createOrder(s, { contactId, code, lines: [{ variantId, quantity }] });
        const { subtotal, discountTotal, taxTotal, shipping, total } = await orderById(s, id);
        return [subtotal, discountTotal, taxTotal, shipping, total];
      });
    // 20% of 2,000,000 is 400,000; tax on 1,600,000; delivery without tax.
    expect(await make(2, 'BAHAR')).toEqual([2_000_000n, 400_000n, 160_000n, 300_000n, 2_060_000n]);
    // Never more than the limit; free delivery counts from the goods before the discount.
    expect(await make(5, ' bahar ')).toEqual([5_000_000n, 500_000n, 450_000n, 0n, 4_950_000n]);
    await expect(make(1, 'BAHAR')).rejects.toThrow('shop.code_too_small');
    await expect(make(2, 'PAIZ')).rejects.toThrow('shop.code_unknown');
  });

  it('gives the last use of a code to one buyer, and gives it back when the order is cancelled', async () => {
    const shop = await newShop(db, owner);
    const { as, boss } = shop;
    const { variantId } = await shop.goods(50);
    const contactId = (await shop.customer()).id;
    const discountId = await as(boss, (s) =>
      addDiscount(s, { title: 'یک نفر', code: 'ONE', kind: 'amount', value: 1_000_000n, uses: 1 }),
    );
    const make = () =>
      as(boss, (s) =>
        createOrder(s, {
          contactId,
          code: 'ONE',
          lines: [{ variantId, quantity: 1 }],
          place: true,
        }),
      );
    const all = await Promise.allSettled([1, 2, 3, 4, 5].map(make));
    const [won] = all.flatMap((one) => (one.status === 'fulfilled' ? [one.value] : []));
    expect(all.filter((one) => one.status === 'fulfilled')).toHaveLength(1);
    const used = () =>
      shop.system(
        async ({ tx }) => (await tx.discount.findUniqueOrThrow({ where: { id: discountId } })).used,
      );
    expect(await used()).toBe(1);
    await expect(make()).rejects.toThrow('shop.code_used_up');
    await as(boss, (s) => cancelOrder(s, { id: won!.id, version: 2, reason: 'منصرف شد' }));
    expect(await used()).toBe(0);
    await make();
    const row = await as(boss, async ({ tx }) =>
      tx.discount.findUniqueOrThrow({ where: { id: discountId } }),
    );
    await as(boss, (s) =>
      switchDiscount(s, { id: discountId, version: row.version, enabled: false }),
    );
    await expect(make()).rejects.toThrow('shop.code_unknown');
  });

  it('lets a seller give a discount up to the limit, and only the manager more', async () => {
    const shop = await newShop(db, owner);
    const { as } = shop;
    const { variantId } = await shop.goods(5);
    const actions = ['customer.view', 'customer.edit', 'product.view', 'order.view', 'order.edit'];
    const plain = await shop.member({ role: 'custom', customActions: actions });
    const seller = await shop.member({
      role: 'custom',
      customActions: [...actions, 'discount.give'],
    });
    const contactId = (await shop.customer()).id;
    const make = (who: string, hand: { kind: 'percent' | 'amount'; value: bigint } | null) =>
      as(who, (s) => createOrder(s, { contactId, hand, lines: [{ variantId, quantity: 1 }] }));
    await make(plain, null);
    await expect(make(plain, { kind: 'percent', value: 1n })).rejects.toThrow('access.denied');
    const { id } = await make(seller, { kind: 'percent', value: 1_000n });
    await make(seller, { kind: 'amount', value: 1_000_000n });
    for (const [kind, value] of [
      ['percent', 1_001n],
      ['amount', 1_000_010n],
    ] as const)
      await expect(make(seller, { kind, value })).rejects.toThrow('access.denied');
    // Fewer goods later must not make the same amount larger than the limit in secret.
    const wide = await shop.goods(5, { price: 1_000_000n });
    await expect(
      as(seller, (s) =>
        editDraft(s, {
          id,
          version: 1,
          lines: [{ variantId: wide.variantId, quantity: 1 }],
          hand: { kind: 'amount', value: 200_000n },
        }),
      ),
    ).rejects.toThrow('access.denied');
    await make(shop.boss, { kind: 'percent', value: 5_000n });
  });
});

describe('who sees and changes an order', () => {
  it('keeps to own records, hides phone and money, and needs the right to cancel', async () => {
    const shop = await newShop(db, owner);
    const { as, boss, member } = shop;
    const { variantId } = await shop.goods(9, { cost: 1_000n });
    const seller = await member({ role: 'seller' });
    const other = await member({ role: 'seller' });
    const packer = await member({
      role: 'custom',
      customActions: ['order.view', 'order.edit', 'product.view'],
    });
    const contactId = (await shop.customer(seller, ['09121234567'])).id;
    const { id } = await as(seller, (s) =>
      createOrder(s, {
        contactId,
        lines: [{ variantId, quantity: 1 }],
        delivery: { name: 'خریدار', phone: '0912 123 4567', address: 'تهران، خیابان نمونه' },
      }),
    );
    expect((await read(shop, id, seller)).phone).toBe('+989121234567');
    await expect(read(shop, id, other)).rejects.toThrow('not_found');
    expect(await as(other, (s) => orders(s))).toEqual([]);
    const seen = await read(shop, id, packer);
    expect([seen.phone, seen.address, seen.lines[0]!.unitCost, seen.payments]).toEqual([
      null,
      '',
      null,
      [],
    ]);
    await expect(
      as(other, (s) => editDelivery(s, { id, version: 1, delivery: { name: 'x' } })),
    ).rejects.toThrow('not_found');
    await as(boss, (s) => placeOrder(s, { id, version: 1 }));
    await expect(
      as(packer, (s) => cancelOrder(s, { id, version: 2, reason: 'x' })),
    ).rejects.toThrow('access.denied');
    await expect(
      as(packer, (s) =>
        recordPayment(s, {
          id,
          version: 2,
          nonce: crypto.randomUUID(),
          amount: 10n,
          method: 'cash',
        }),
      ),
    ).rejects.toThrow('access.denied');
    expect((await read(shop, id)).status).toBe('waiting');
  });

  it('finds orders of every channel in one list by number, name, phone, code and state', async () => {
    const shop = await newShop(db, owner);
    const { as, boss } = shop;
    const { variantId } = await shop.goods(9);
    const contactId = (await shop.customer(boss, ['09121234567'])).id;
    const one = await as(boss, (s) =>
      createOrder(s, { contactId, lines: [{ variantId, quantity: 1 }] }),
    );
    const two = await shop.system((s) => buy(shop, s, variantId));
    const ids = async (filter: Parameters<typeof orders>[1]) =>
      (await as(boss, (s) => orders(s, filter))).map((row) => row.id);
    expect(await ids({})).toEqual([two.id, one.id]);
    expect(await ids({ channel: 'telegram' })).toEqual([two.id]);
    expect(await ids({ status: 'draft' })).toEqual([one.id]);
    expect(await ids({ q: '۱۰۰۱' })).toEqual([one.id]);
    expect(await ids({ q: '۰۹۱۲۱۲۳۴۵۶۷' })).toEqual([one.id]);
    expect(await ids({ q: two.trackingCode.toLowerCase() })).toEqual([two.id]);
    expect(await ids({ q: 'مشتری نمونه' })).toEqual([one.id]);
    expect(await ids({ contactId })).toEqual([one.id]);
    expect(await ids({ status: 'refund' })).toEqual([]);
    expect(await ids({ before: 1002 })).toEqual([one.id]);
  });

  it('changes a draft, but not the goods of an order that holds them', async () => {
    const shop = await newShop(db, owner);
    const { as, boss } = shop;
    const { variantId } = await shop.goods(9);
    const contactId = (await shop.customer()).id;
    const { id } = await as(boss, (s) =>
      createOrder(s, { contactId, lines: [{ variantId, quantity: 1 }] }),
    );
    await as(boss, (s) =>
      editDraft(s, { id, version: 1, lines: [{ variantId, quantity: 3 }], shipping: 100_000n }),
    );
    expect((await read(shop, id)).total).toBe(30_100_000n);
    await as(boss, (s) => placeOrder(s, { id, version: 2 }));
    await expect(
      as(boss, (s) => editDraft(s, { id, version: 3, lines: [{ variantId, quantity: 1 }] })),
    ).rejects.toThrow('shop.not_draft');
    await as(boss, (s) =>
      editDelivery(s, { id, version: 3, delivery: { name: 'گیرنده', address: 'شیراز' } }),
    );
    const copy = await as(boss, (s) => copyOrder(s, id));
    expect(await read(shop, copy.id)).toMatchObject({
      status: 'draft',
      address: 'شیراز',
      total: 30_000_000n,
    });
    expect(await version(shop, id)).toMatchObject({ version: 4 });
  });

  it('gives the orders of somebody who leaves to another person', async () => {
    const shop = await newShop(db, owner);
    const { as, boss, member } = shop;
    const { variantId } = await shop.goods(9);
    const seller = await member({ role: 'seller' });
    const contactId = (await shop.customer(seller)).id;
    const { id } = await as(seller, (s) =>
      createOrder(s, { contactId, lines: [{ variantId, quantity: 1 }] }),
    );
    const given = await as(boss, (s) => giveRecords(s, { from: seller, to: boss }));
    expect(given).toMatchObject({ orders: 1, contacts: 1 });
    expect((await read(shop, id)).ownerId).toBe(boss);
  });
});
