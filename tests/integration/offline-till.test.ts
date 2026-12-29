import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, testDatabase } from '../support/database';
import { newShop } from '../support/shop';
import { openTill, countTill } from '@/lib/shop/till';
import { tillView } from '@/lib/shop/till-view';
import { prepareOffline, syncSale, endOffline, resolveShortage } from '@/lib/shop/offline';
import { setBranchPrice } from '@/lib/shop/branches';
import { delivery, insertOrder, placeCore } from '@/lib/shop/orders';
import { quote } from '@/lib/shop/quote';
import { returnSale } from '@/lib/shop/counter';

const db = testDatabase(6);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
});
afterAll(async () => {
  await db.close();
  await owner.end();
});
const uuid = () => crypto.randomUUID();
async function setup() {
  const a = await newShop(db, owner);
  const { branchId, as } = a;
  const cashier = await a.member({ role: 'cashier', branches: [branchId] });
  const { variantId } = await a.goods(2, { barcode: '56789' });
  const shiftId = await as(cashier, (s) =>
    openTill(s, { branchId, name: 'الف', cash: 0n, nonce: uuid() }),
  );
  const who = { shiftId, device: uuid() };
  const catalogue = await as(cashier, (s) => prepareOffline(s, who));
  const session = { ...who, id: catalogue.id };
  const sale = {
    position: 1,
    total: '20000000',
    currency: 'IRR',
    lines: [{ variantId, quantity: 2 }],
  };
  const sync = () => as(cashier, (s) => syncSale(s, session, sale));
  return { ...a, cashier, shiftId, variantId, session, who, sale, sync };
}
it('binds the price list to the shift, rejects gaps and forgery and posts one payment across lost replies', async () => {
  const a = await setup();
  const { as, cashier, shiftId, branchId, variantId, session, sale, sync } = a;
  const other = await a.member({ role: 'cashier' });
  await expect(as(other, (s) => syncSale(s, session, sale))).rejects.toThrow('not_found');
  await expect(as(cashier, (s) => prepareOffline(s, { shiftId, device: uuid() }))).rejects.toThrow(
    'crm.conflict',
  );
  await expect(as(cashier, (s) => syncSale(s, session, { ...sale, position: 2 }))).rejects.toThrow(
    'crm.conflict',
  );
  await expect(as(cashier, (s) => syncSale(s, session, { ...sale, total: '10' }))).rejects.toThrow(
    'shop.price_changed',
  );
  const close = () =>
    as(cashier, (s) => countTill(s, shiftId, 'close', BigInt(sale.total), uuid()));
  await expect(close()).rejects.toThrow('shop.till_pending');
  await expect(as(cashier, (s) => endOffline(s, session, 2))).rejects.toThrow('crm.conflict');
  await as(a.boss, (s) => setBranchPrice(s, { branchId, variantId, price: 15000000n, version: 0 }));
  expect((await as(cashier, (s) => prepareOffline(s, a.who))).items[0]?.unitPrice).toBe('10000000');
  const [first, second] = await Promise.all([sync(), sync()]);
  expect(second).toBe(first);
  await expect(
    as(cashier, (s) => syncSale(s, session, { ...sale, lines: [{ variantId, quantity: 1 }] })),
  ).rejects.toThrow('crm.conflict');
  expect(await a.system((s) => s.tx.payment.count())).toBe(1);
  expect(await a.shelf(variantId)).toMatchObject({ onHand: 0, held: 0, ledger: 0 });
  await as(cashier, (s) => endOffline(s, session, 2));
  await close();
  const report = await as(cashier, (s) => tillView(s, { shift: shiftId }));
  expect(report.desk?.entries.map((e) => e.kind)).toEqual(['opening', 'sale', 'closing']);
  expect(report.desk?.shift.expected).toBe(BigInt(sale.total));
});
it('keeps earlier reservations, posts only available stock and shows the shortfall only to the branch manager', async () => {
  const a = await setup();
  const { branchId, as, boss, variantId, cashier } = a;
  const manager = await a.member({ role: 'branch_manager', branches: [branchId] });
  const other = await a.member({ role: 'branch_manager', branches: [] });
  await a.system(async (s) => {
    const found = await quote(s, [{ variantId, quantity: 1 }], { branchId });
    const draft = await insertOrder(
      s,
      { channel: 'telegram', branchId, ownerId: boss, contactId: null },
      delivery.parse({}),
      found,
    );
    await placeCore(s, draft, 30);
  }, 'telegram');
  const number = await a.sync();
  expect(await a.sync()).toBe(number);
  expect(await a.shelf(variantId)).toMatchObject({ held: 1, promised: 1, onHand: 1, ledger: 1 });
  const read = (by: string) => as(by, (s) => tillView(s, { branch: branchId }));
  expect((await read(cashier)).conflicts).toEqual([]);
  await expect(read(other)).rejects.toThrow('not_found');
  const { conflicts } = await read(manager);
  expect(conflicts).toMatchObject([{ missing: 1, order: { number } }]);
  const resolve = (by: string) =>
    as(by, (s) => resolveShortage(s, conflicts[0]!.id, 'بررسی و شمارش شد'));
  await expect(resolve(other)).rejects.toThrow('not_found');
  await expect(resolve(cashier)).rejects.toThrow('access.denied');
  await resolve(manager);
  expect((await read(manager)).conflicts).toEqual([]);
  expect(await a.system((s) => s.tx.tillConflict.findFirstOrThrow())).toMatchObject({
    state: 'resolved',
    resolution: 'بررسی و شمارش شد',
  });
});
it('accounts for a physical return even when no stock remained during sync', async () => {
  const a = await setup();
  await a.sync();
  const { session, sale, as, boss, branchId } = a;
  const number = await as(a.cashier, (s) => syncSale(s, session, { ...sale, position: 2 }));
  const shiftId = await as(boss, (s) =>
    openTill(s, { branchId, name: 'ب', cash: 20000000n, nonce: uuid() }),
  );
  const order = await a.system((s) =>
    s.tx.order.findFirstOrThrow({ where: { number }, include: { lines: true } }),
  );
  await as(boss, (s) =>
    returnSale(s, {
      id: order.id,
      version: order.version,
      shiftId,
      nonce: uuid(),
      lineId: order.lines[0]!.id,
      quantity: 1,
      restock: true,
      reason: 'مرجوعی',
      method: 'cash',
    }),
  );
  expect(await a.shelf(a.variantId)).toMatchObject({ onHand: 1, ledger: 1 });
});
