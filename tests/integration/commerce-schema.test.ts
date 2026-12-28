import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, testDatabase } from '../support/database';
import { newShop } from '../support/shop';

const db = testDatabase();
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
});
afterAll(async () => {
  await db.close();
  await owner.end();
});

it('keeps pending names unclaimed and rejects forged proof and first-party hosts', async () => {
  const a = await newShop(db, owner);
  const b = await newShop(db, owner);
  const data = { name: 'Shop', domain: 'shop.example.test', domainToken: 'challenge' };
  const create = (shop: typeof a, domain: string, proved = false) =>
    shop.system(({ tx, businessId }) =>
      tx.store.create({
        data: {
          ...data,
          businessId,
          slug: businessId,
          domain,
          domainProvedAt: proved ? new Date() : null,
        },
      }),
    );
  await expect(create(a, 'aifekr.com')).rejects.toThrow(/store_pending_only/);
  await expect(create(a, 'x.aifekr.com')).rejects.toThrow(/store_pending_only/);
  await expect(create(a, data.domain, true)).rejects.toThrow(/store_pending_only/);
  await create(a, data.domain);
  await create(b, data.domain);
});

it('binds prices to the same business even when a valid variant ID is known', async () => {
  const a = await newShop(db, owner);
  const b = await newShop(db, owner);
  const { variantId } = await a.goods(0);
  const price = (shop: typeof a) =>
    shop.system(({ tx, businessId }) =>
      tx.branchPrice.create({
        data: { businessId, branchId: shop.branchId, variantId, price: 12000n, currency: 'IRR' },
      }),
    );
  await price(a);
  await expect(price(b)).rejects.toMatchObject({ code: 'P2003' });
});

it('allows one open shift, unique ledger keys and positions, and immutable entries in shift currency', async () => {
  const shop = await newShop(db, owner);
  const { businessId, branchId, boss } = shop;
  const cashierId = await shop.system(
    async ({ tx }) => (await tx.membership.findFirstOrThrow({ where: { userId: boss } })).id,
  );
  const till = await shop.system(({ tx }) =>
    tx.till.create({ data: { businessId, branchId, name: 'Test' } }),
  );
  const open = () =>
    shop.system(({ tx }) =>
      tx.tillShift.create({ data: { businessId, tillId: till.id, cashierId, currency: 'IRR' } }),
    );
  const { id: shiftId } = await open();
  await expect(open()).rejects.toMatchObject({ code: 'P2002' });
  const entry = (key: string, position: number, amount: bigint, currency = 'IRR') =>
    shop.system(({ tx }) =>
      tx.tillEntry.create({
        data: {
          businessId,
          shiftId,
          actorId: cashierId,
          key,
          position,
          amount,
          currency,
          kind: amount < 0n ? 'out' : 'in',
          method: 'cash',
        },
      }),
    );
  const first = await entry('a', 1, 100n);
  await expect(entry('a', 2, 100n)).rejects.toMatchObject({ code: 'P2002' });
  await expect(entry('b', 1, 100n)).rejects.toMatchObject({ code: 'P2002' });
  await expect(entry('b', 2, 100n, 'USD')).rejects.toMatchObject({ code: 'P2003' });
  await entry('b', 2, -30n);
  await expect(
    shop.system(({ tx }) =>
      tx.tillEntry.update({ where: { id: first.id }, data: { amount: 10n } }),
    ),
  ).rejects.toThrow(/permission denied/);
  const sum = await shop.system(({ tx }) =>
    tx.tillEntry.aggregate({ where: { shiftId, method: 'cash' }, _sum: { amount: true } }),
  );
  expect(sum._sum.amount).toBe(70n);
});

it('deduplicates 200 POS keys after a partial batch even with fresh order numbers', async () => {
  const shop = await newShop(db, owner);
  const { businessId, branchId, boss } = shop;
  const shiftId = await shop.system(async ({ tx }) => {
    const { id: cashierId } = await tx.membership.findFirstOrThrow({ where: { userId: boss } });
    const { id: tillId } = await tx.till.create({ data: { businessId, branchId, name: 'Test' } });
    return (await tx.tillShift.create({ data: { businessId, tillId, cashierId, currency: 'IRR' } }))
      .id;
  });
  const submit = (offset: number, length: number) =>
    shop.system(({ tx }) =>
      tx.order.createMany({
        skipDuplicates: true,
        data: Array.from({ length }, (_, i) => ({
          businessId,
          branchId,
          ownerId: boss,
          shiftId,
          channel: 'pos',
          status: 'draft',
          saleKey: shiftId + '-' + i,
          number: offset + i,
          trackingCode: crypto.randomUUID(),
          subtotal: 10n,
          discountTotal: 0n,
          taxTotal: 0n,
          shipping: 0n,
          total: 10n,
          currency: 'IRR',
        })),
      }),
    );
  expect((await submit(1000, 83)).count).toBe(83);
  expect((await submit(2000, 200)).count).toBe(117);
  expect((await submit(3000, 200)).count).toBe(0);
  expect(await shop.system(({ tx }) => tx.order.count({ where: { shiftId } }))).toBe(200);
});
