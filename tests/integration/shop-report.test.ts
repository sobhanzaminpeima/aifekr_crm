import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { addTaxRate } from '@/lib/shop/catalog';
import {
  cancelOrder,
  confirmOrder,
  createOrder,
  deliverOrder,
  orderById,
  sendOrder,
} from '@/lib/shop/orders';
import { salesReport } from '@/lib/shop/report';
import { returnGoods } from '@/lib/shop/returns';
import { addDays, dayIn } from '@/lib/time';
import { connect, testDatabase } from '../support/database';
import { newShop } from '../support/shop';

const db = testDatabase(4);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
});
afterAll(async () => {
  await db.close();
  await owner.end();
});
const zone = 'Asia/Tehran';

it('counts sales, best sellers, channels, returns and the margin from the orders', async () => {
  const shop = await newShop(db, owner);
  const { as, boss, member, branchId } = shop;
  const taxRateId = await as(boss, (s) =>
    addTaxRate(s, { name: 'ارزش افزوده', rate: 1_000, included: false }),
  );
  const coat = await shop.goods(10, { cost: 6_000_000n, taxRateId });
  const scarf = await shop.goods(10, { name: 'روسری', price: 2_000_000n });
  const { id: contactId } = await shop.customer();
  const sell = async (variantId: string, quantity: number, shipping = 0n, by = boss) => {
    const { id } = await as(by, (s) =>
      createOrder(s, { contactId, lines: [{ variantId, quantity }], shipping, place: true }),
    );
    const step = async (to: typeof confirmOrder) => {
      const { version } = await as(boss, (s) => orderById(s, id));
      await as(boss, (s) => to(s, { id, version }));
    };
    return { id, step };
  };
  const today = dayIn(new Date(), zone);
  const report = (who = boss) =>
    as(who, (s) => salesReport(s, { from: addDays(today, -6), to: today, zone }));
  expect(await report()).toMatchObject({
    orders: 0,
    amount: 0n,
    best: [],
    channels: [],
    margin: { amount: 0n },
  });

  const first = await sell(coat.variantId, 3, 500_000n);
  // An order that nobody has confirmed is not a sale.
  expect((await report()).orders).toBe(0);
  await first.step(confirmOrder);
  const second = await sell(scarf.variantId, 2);
  await second.step(confirmOrder);
  const third = await sell(coat.variantId, 5);
  await third.step(confirmOrder);
  const { version } = await as(boss, (s) => orderById(s, third.id));
  await as(boss, (s) => cancelOrder(s, { id: third.id, version, reason: 'پشیمان شد' }));

  const sold = await report();
  expect(sold).toMatchObject({
    orders: 2,
    // 3 × 1,000,000 with a tenth of tax, and 2 × 200,000 toman. The way to the house is not a sale.
    amount: 33_000_000n + 4_000_000n,
    channels: [{ channel: 'manual', orders: 2, amount: 37_000_000n }],
    best: [
      { name: 'مانتو آوا', quantity: 3, amount: 33_000_000n },
      { name: 'روسری', quantity: 2, amount: 4_000_000n },
    ],
    returns: { orders: 0, amount: 0n, pieces: 0 },
    // Without tax: 30 less 18 million. Nobody has said what the scarf has cost.
    margin: { amount: 12_000_000n, revenue: 30_000_000n, unknown: 1 },
  });
  expect(sold.days).toHaveLength(7);
  expect(sold.days.at(-1)).toMatchObject({ day: today, orders: 2, amount: 37_000_000n });

  await first.step(sendOrder);
  await first.step(deliverOrder);
  const back = async (restock: boolean) => {
    const order = await as(boss, (s) => orderById(s, first.id));
    await as(boss, (s) =>
      returnGoods(s, {
        id: first.id,
        version: order.version,
        nonce: crypto.randomUUID(),
        reason: 'اندازه نبود',
        restock,
        lines: [{ lineId: order.lines[0]!.id, quantity: 1 }],
      }),
    );
  };
  await back(true);
  expect(await report()).toMatchObject({
    amount: 37_000_000n,
    returns: { orders: 1, amount: 11_000_000n, pieces: 1 },
    margin: { amount: 8_000_000n, revenue: 20_000_000n },
  });
  // A broken one came back: its money is gone, and so are the goods.
  await back(false);
  expect(await report()).toMatchObject({
    returns: { orders: 1, amount: 22_000_000n, pieces: 2 },
    margin: { amount: 10_000_000n - 12_000_000n },
  });

  // Whoever sees only their own records sees only their own sales, and no margin.
  const limited = await member({
    role: 'custom',
    customActions: ['report.sales'],
    branches: [branchId],
    own: true,
  });
  const mine = await report(limited);
  expect(mine).toMatchObject({ orders: 0, amount: 0n, best: [], margin: null });
  expect(mine.returns).toEqual({ orders: 0, amount: 0n, pieces: 0 });
  const stranger = await member({ role: 'custom', customActions: ['order.view'] });
  await expect(report(stranger)).rejects.toThrow('access.denied');
  await expect(
    as(boss, (s) => salesReport(s, { from: '2020-01-01', to: '2024-01-01', zone })),
  ).rejects.toThrow('shop.invalid');
});
