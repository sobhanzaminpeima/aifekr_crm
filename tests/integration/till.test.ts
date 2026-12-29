import { setBranchPrice } from '@/lib/shop/branches';
import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { newToken } from '@/lib/accounts/token';
import { lockBusiness } from '@/lib/business/lock';
import { openTill, countTill } from '@/lib/shop/till';
import { tillView } from '@/lib/shop/till-view';
import { editSale, sell, returnSale } from '@/lib/shop/counter';
import { configure } from '@/lib/shop/store';
import { adjust, checkout } from '@/lib/shop/web-cart';
import { delivery, insertOrder, placeCore } from '@/lib/shop/orders';
import { quote } from '@/lib/shop/quote';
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
const uuid = () => crypto.randomUUID();
async function setup() {
  const a = await newShop(db, owner);
  const { branchId, as } = a;
  const cashier = await a.member({ role: 'cashier', branches: [branchId] });
  const { variantId } = await a.goods(1, { barcode: '12345' });
  const input = { branchId, name: 'یک', cash: 1000000n, nonce: uuid() };
  const shiftId = await as(cashier, (s) => openTill(s, input));
  const rev = { shiftId, sale: uuid(), version: 0 };
  await as(cashier, (s) => editSale(s, rev, variantId, 1));
  const pay = {
    ...rev,
    version: 1,
    total: 10000000n,
    cash: 4000000n,
    card: 5000000n,
    transfer: 1000000n,
  };
  const buy = () => as(cashier, (s) => sell(s, pay));
  return { ...a, variantId, input, shiftId, cashier, pay, buy };
}
it('holds without reserving, commits split tenders once and reconciles cash by ledger position', async () => {
  const a = await setup();
  const { as, cashier, shiftId, pay, buy } = a;
  expect(await as(cashier, (s) => openTill(s, a.input))).toBe(shiftId);
  const view = await as(cashier, (s) =>
    tillView(s, { shift: shiftId, sale: pay.sale, q: '۱۲۳۴۵' }),
  );
  expect(view.desk?.matches.map((v) => v.id)).toEqual([a.variantId]);
  expect(view.desk?.basket.total).toBe(pay.total);
  expect(await a.shelf(a.variantId)).toMatchObject({ held: 0, onHand: 1 });
  await expect(as(cashier, (s) => sell(s, { ...pay, cash: 0n }))).rejects.toThrow('shop.amount');
  const [id, again] = await Promise.all([buy(), buy()]);
  expect(again).toBe(id);
  const order = await a.system((s) =>
    s.tx.order.findFirstOrThrow({ include: { payments: true, lines: true } }),
  );
  expect(order).toMatchObject({
    channel: 'pos',
    status: 'delivered',
    paid: pay.total,
    ownerId: cashier,
  });
  expect(order.payments).toHaveLength(3);
  const back = {
    id,
    shiftId,
    version: order.version,
    nonce: uuid(),
    lineId: order.lines[0]!.id,
    quantity: 1,
    restock: true,
    reason: 'نمونه',
    method: 'card' as const,
  };
  await expect(as(cashier, (s) => returnSale(s, back))).rejects.toThrow('access.denied');
  const nonce = uuid();
  for (let i = 0; i < 2; i++)
    await as(cashier, (s) => countTill(s, shiftId, 'out', 100000n, nonce));
  await as(cashier, (s) => countTill(s, shiftId, 'in', 200000n, uuid()));
  await as(cashier, (s) => countTill(s, shiftId, 'close', 5000000n, uuid()));
  const report = await as(cashier, (s) => tillView(s, { shift: shiftId }));
  const { shift, entries } = report.desk!;
  expect(entries.map((e) => e.position)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  expect(shift.expected).toBe(
    entries.filter((e) => e.method === 'cash').reduce((n, e) => n + e.amount, 0n),
  );
  expect(shift.counted! - shift.expected!).toBe(-100000n);
  await expect(buy()).rejects.toThrow('crm.conflict');
  const next = await as(a.boss, (s) => openTill(s, { ...a.input, nonce: uuid() }));
  const refund = () => as(a.boss, (s) => returnSale(s, { ...back, shiftId: next }));
  await Promise.all([refund(), refund()]);
  expect(await a.shelf(a.variantId)).toMatchObject({ onHand: 1, ledger: 1 });
  expect(await a.system((s) => s.tx.refund.count())).toBe(1);
  expect(
    await a.system((s) => s.tx.tillEntry.findFirst({ where: { kind: 'return' } })),
  ).toMatchObject({ amount: -pay.total, method: 'card' });
});
it('denies a seller, a different cashier and a cashier outside the branch', async () => {
  const a = await setup();
  const other = await a.member({ role: 'cashier' });
  const denied = await a.member({ role: 'cashier', branches: [] });
  const seller = await a.member({ role: 'seller' });
  await expect(a.as(other, (s) => sell(s, a.pay))).rejects.toThrow('not_found');
  await expect(a.as(denied, (s) => openTill(s, a.input))).rejects.toThrow('not_found');
  await expect(a.as(seller, (s) => openTill(s, a.input))).rejects.toThrow('access.denied');
});
it('allows exactly one claim to the last piece across store, Telegram and POS', async () => {
  vi.stubEnv('CRM_SHOWCASE', 'on');
  try {
    const a = await setup();
    const { businessId, branchId, variantId } = a;
    const address = { host: '', slug: businessId };
    await a.as(a.boss, (s) =>
      configure(s, {
        slug: businessId,
        name: 'آوا',
        branchId,
        theme: 'simple',
        intro: '',
        keywords: '',
        enabled: true,
        domain: '',
        version: 0,
      }),
    );
    const token = newToken();
    await a.system((s) => adjust(s, address, token, variantId, 1, 0), 'store');
    const { version } = await a.system((s) =>
      s.tx.cart.findFirstOrThrow({ where: { channel: 'store' } }),
    );
    const results = await Promise.allSettled([
      a.system(
        (s) =>
          checkout(s, address, token, {
            version,
            route: 'pickup',
            total: a.pay.total,
            recipient: { name: 'نمونه', phone: '09121234567' },
          }),
        'store',
      ),
      a.system(async (s) => {
        await lockBusiness(s);
        const found = await quote(s, [{ variantId, quantity: 1 }], { branchId });
        const draft = await insertOrder(
          s,
          { channel: 'telegram', branchId, ownerId: a.boss, contactId: null },
          delivery.parse({}),
          found,
        );
        return placeCore(s, draft, 30);
      }, 'telegram'),
      a.buy(),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    for (const r of results)
      if (r.status === 'rejected') expect(String(r.reason)).toMatch(/sold_out|gone/);
    expect(await a.system((s) => s.tx.order.count())).toBe(1);
    const stock = await a.shelf(variantId);
    expect(stock.onHand - stock.held).toBe(0);
  } finally {
    vi.unstubAllEnvs();
  }
});
it('checks branch prices again and keeps a held basket until the cashier clears it', async () => {
  const a = await setup();
  const { branchId, variantId, shiftId, pay, cashier, as } = a;
  const change = { branchId, variantId, price: 9000000n, version: 0 };
  await expect(as(cashier, (s) => setBranchPrice(s, change))).rejects.toThrow('access.denied');
  await as(a.boss, (s) => setBranchPrice(s, change));
  await expect(a.buy()).rejects.toThrow('shop.price_changed');
  expect(await a.system((s) => s.tx.payment.count())).toBe(0);
  const current = await as(cashier, (s) =>
    tillView(s, { shift: shiftId, sale: pay.sale, q: 'مانتو' }),
  );
  expect(current.desk?.basket.total).toBe(change.price);
  expect(current.desk?.matches[0]?.price).toBe(change.price);
  const close = () => as(cashier, (s) => countTill(s, shiftId, 'close', a.input.cash, uuid()));
  await expect(close()).rejects.toThrow('shop.till_held');
  await as(cashier, (s) => editSale(s, { shiftId, sale: pay.sale, version: 1 }, variantId, -1));
  await close();
  expect(await a.shelf(variantId)).toMatchObject({ onHand: 1, held: 0 });
});

it('accepts identical retries but refuses a changed tender, revision or drawer movement', async () => {
  const { as, cashier, shiftId, pay, buy, system } = await setup();
  const id = await buy();
  const changed = (patch: Partial<typeof pay>) => as(cashier, (s) => sell(s, { ...pay, ...patch }));
  await expect(changed({ cash: pay.card, card: pay.cash })).rejects.toThrow('crm.conflict');
  await expect(changed({ version: pay.version + 1 })).rejects.toThrow('crm.conflict');
  await expect(changed({ total: pay.total + 10n })).rejects.toThrow('crm.conflict');
  expect(await buy()).toBe(id);
  const nonce = uuid();
  const move = (kind: 'in' | 'out' | 'close', value: bigint) =>
    as(cashier, (s) => countTill(s, shiftId, kind, value, nonce));
  await Promise.all([move('in', 100n), move('in', 100n)]);
  await expect(move('out', 100n)).rejects.toThrow('crm.conflict');
  await expect(move('in', 200n)).rejects.toThrow('crm.conflict');
  await expect(move('close', 100n)).rejects.toThrow('crm.conflict');
  const entries = await system((s) =>
    s.tx.tillEntry.findMany({ where: { shiftId }, orderBy: { position: 'asc' } }),
  );
  expect(entries.map((e) => e.amount)).toEqual([1000000n, pay.cash, pay.card, pay.transfer, 100n]);
});
