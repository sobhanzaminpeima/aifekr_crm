import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { lockBusiness } from '@/lib/business/lock';
import { money } from '@/lib/money';
import { onlineProvider, type PaymentProvider } from '@/lib/payment';
import { answerTest, testProvider } from '@/lib/payment/test-provider';
import {
  cancelOrder,
  confirmOrder,
  insertOrder,
  lockOrder,
  orderById,
  orders,
  placeCore,
  sweepExpired,
} from '@/lib/shop/orders';
import {
  beginPayment,
  checkPayment,
  endWaiting,
  openPayment,
  paymentByToken,
  recordPayment,
} from '@/lib/shop/payments';
import { recordRefund } from '@/lib/shop/returns';
import { countStock } from '@/lib/shop/stock';
import { quote } from '@/lib/shop/quote';
import { connect, testDatabase } from '../support/database';
import { inBusiness } from '../support/members';
import { holding, newShop } from '../support/shop';

const db = testDatabase(12);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
});
afterAll(async () => {
  await db.close();
  await owner.end();
});

const to = { name: 'خریدار', phone: null, address: 'تهران', postalCode: null, note: '' };
/** An order that waits for its money, with a link that the buyer has opened. */
async function waiting(stock = 1) {
  const shop = await newShop(db, owner);
  const { variantId } = await shop.goods(stock);
  const { system: run, boss, branchId } = shop;
  const bank = testProvider(run);
  const order = async () =>
    run(async (s) => {
      await lockBusiness(s);
      const found = await quote(s, [{ variantId, quantity: 1 }]);
      const source = { channel: 'telegram' as const, branchId, ownerId: boss, contactId: null };
      return placeCore(s, await insertOrder(s, source, to, found), 30);
    });
  const open = (id: string, provider = bank.name) =>
    run(async (s) => openPayment(s, await lockOrder(s, id), provider));
  const read = (id: string) => shop.as(boss, (s) => orderById(s, id));
  const outOfTime = (id: string) =>
    inBusiness(owner, shop.businessId, () =>
      owner.query(`update "Order" set "holdUntil" = now() - interval '1 minute' where "id" = $1`, [
        id,
      ]),
    );
  return { ...shop, run, bank, variantId, order, open, read, outOfTime };
}
const page = 'https://crm.example/pay/x';

describe('a payment online', () => {
  it('counts only when the server has asked the bank, and counts once', async () => {
    const { run, bank, order, open, read, shelf, variantId } = await waiting();
    const { id } = await order();
    const { id: paymentId, token } = await open(id);
    // The buyer comes back without having paid, or calls the address of the return directly.
    expect(await checkPayment(run, bank, paymentId)).toBe('pending');
    expect(await beginPayment(run, bank, token, page)).toBe(page + '/test');
    expect(await checkPayment(run, bank, paymentId)).toBe('pending');
    expect((await read(id)).status).toBe('waiting');
    await answerTest(run, paymentId, 'paid');
    // The first answer stays.
    await answerTest(run, paymentId, 'cancelled');
    const all = await Promise.all(
      Array.from({ length: 8 }, () => checkPayment(run, bank, paymentId)),
    );
    expect(new Set(all)).toEqual(new Set(['paid']));
    const done = await read(id);
    expect(done).toMatchObject({ status: 'confirmed', paid: 10_000_000n, total: 10_000_000n });
    expect(done.events.map((one) => one.kind).toReversed()).toEqual([
      'created',
      'placed',
      'paid',
      'confirmed',
    ]);
    expect(await shelf(variantId)).toEqual(holding(0));
    await expect(beginPayment(run, bank, token, page)).rejects.toThrow('shop.payment_over');
  });

  it('refuses another amount, another currency and a refusal of the bank', async () => {
    const { run, bank, order, open, read, alerts } = await waiting(3);
    const answers: {
      answer: Awaited<ReturnType<PaymentProvider['verify']>>;
      note: string | null;
    }[] = [
      {
        answer: { status: 'paid', amount: money(9_999_990n, 'IRR'), receipt: '1' },
        note: 'amount',
      },
      {
        answer: { status: 'paid', amount: money(10_000_000n, 'USD'), receipt: '2' },
        note: 'amount',
      },
      { answer: { status: 'failed' }, note: null },
    ];
    for (const { answer, note } of answers) {
      const { id } = await order();
      const { id: paymentId, token } = await open(id);
      const provider: PaymentProvider = { ...bank, verify: async () => answer };
      await beginPayment(run, provider, token, page);
      expect(await checkPayment(run, provider, paymentId)).toBe('failed');
      expect(await checkPayment(run, bank, paymentId)).toBe('failed');
      expect(await read(id)).toMatchObject({ status: 'waiting', paid: 0n });
      const row = await run(({ tx }) => tx.payment.findUniqueOrThrow({ where: { id: paymentId } }));
      expect(row).toMatchObject({ status: 'failed', note });
    }
    // Somebody has to look where that money is.
    expect(await alerts()).toEqual(['order_problem', 'order_problem']);
  });

  it('cannot use the reference of one payment for another', async () => {
    const { run, bank, order, open } = await waiting(3);
    const [one, two] = [await order(), await order()];
    const [first, second] = [await open(one.id), await open(two.id)];
    await beginPayment(run, bank, first.token, page);
    const thief: PaymentProvider = {
      ...bank,
      start: async () => ({ reference: 'test-' + first.id, url: page }),
    };
    await expect(beginPayment(run, thief, second.token, page)).rejects.toThrow();
  });

  it('that comes after the time wins the goods back when they are still there', async () => {
    const { run, bank, order, open, read, outOfTime, shelf, variantId } = await waiting(1);
    const { id } = await order();
    const { id: paymentId, token } = await open(id);
    await beginPayment(run, bank, token, page);
    await outOfTime(id);
    await endWaiting(run, bank, id);
    expect((await read(id)).status).toBe('cancelled');
    expect(await shelf(variantId)).toEqual(holding(1));
    await answerTest(run, paymentId, 'paid');
    expect(await checkPayment(run, bank, paymentId)).toBe('paid');
    expect(await read(id)).toMatchObject({ status: 'confirmed', paid: 10_000_000n });
    expect(await shelf(variantId)).toEqual(holding(0));
  });

  it('that comes when somebody else has the goods is kept to be given back', async () => {
    const { run, bank, order, open, read, outOfTime, shelf, variantId, alerts, as, boss } =
      await waiting(1);
    const { id } = await order();
    const { id: paymentId, token } = await open(id);
    await beginPayment(run, bank, token, page);
    await outOfTime(id);
    await endWaiting(run, bank, id);
    const next = await order();
    await answerTest(run, paymentId, 'paid');
    const both = await Promise.all([1, 2, 3].map(() => checkPayment(run, bank, paymentId)));
    expect(new Set(both)).toEqual(new Set(['late']));
    expect(await read(id)).toMatchObject({ status: 'cancelled', paid: 10_000_000n, refunded: 0n });
    expect((await read(next.id)).status).toBe('waiting');
    expect(await shelf(variantId)).toEqual(holding(1, 1));
    expect(await alerts()).toEqual(['order_problem']);
    expect(await as(boss, (s) => orders(s, { status: 'refund' }))).toHaveLength(1);
  });

  it('is asked for once more before the goods are given to others', async () => {
    const { run, bank, order, open, read, outOfTime } = await waiting(1);
    const { id } = await order();
    const { id: paymentId, token } = await open(id);
    await beginPayment(run, bank, token, page);
    // Paid, but the buyer has closed the phone and never came back to our page.
    await answerTest(run, paymentId, 'paid');
    await outOfTime(id);
    await endWaiting(run, bank, id);
    expect((await read(id)).status).toBe('confirmed');
  });

  it('stays written down when somebody has counted the promised piece away', async () => {
    const all = await waiting(1);
    const { run, bank, as, boss, order, open, read, outOfTime, shelf, variantId, alerts } = all;
    const count = (seen: number, stock: number) =>
      as(boss, (s) =>
        countStock(s, { nonce: crypto.randomUUID(), items: [{ variantId, seen, stock }] }),
      );
    const { id } = await order();
    const { id: paymentId, token } = await open(id);
    await beginPayment(run, bank, token, page);
    await count(1, 0);
    await answerTest(run, paymentId, 'paid');
    expect(await checkPayment(run, bank, paymentId)).toBe('paid');
    expect(await read(id)).toMatchObject({ status: 'waiting', paid: 10_000_000n, open: 0n });
    expect(await alerts()).toEqual(['order_problem']);
    // The order does not end as if nobody had paid.
    await outOfTime(id);
    await endWaiting(run, bank, id);
    await run((s) => sweepExpired(s, [variantId]));
    const { status, version } = await read(id);
    expect(status).toBe('waiting');
    // The piece is found, and a person confirms.
    await count(0, 1);
    await as(boss, (s) => confirmOrder(s, { id, version }));
    expect((await read(id)).status).toBe('confirmed');
    expect(await shelf(variantId)).toEqual(holding(0));
  });

  it('works only with the newest link, and only for what is still open', async () => {
    const { run, bank, as, boss, order, open, read } = await waiting(1);
    const { id } = await order();
    const [first, second] = [await open(id), await open(id)];
    await expect(beginPayment(run, bank, first.token, page)).rejects.toThrow('shop.payment_over');
    const { version } = await read(id);
    const part = { nonce: crypto.randomUUID(), amount: 4_000_000n, method: 'cash' as const };
    await as(boss, (s) => recordPayment(s, { id, version, ...part }));
    await expect(beginPayment(run, bank, second.token, page)).rejects.toThrow('shop.payment_over');
    const third = await open(id);
    expect((await run((s) => paymentByToken(s, third.token))).amount).toBe(6_000_000n);
    await beginPayment(run, bank, third.token, page);
  });

  it('finds the money of an older link before the buyer pays again', async () => {
    const { run, bank, order, open, read } = await waiting(1);
    const { id } = await order();
    const first = await open(id);
    await beginPayment(run, bank, first.token, page);
    await answerTest(run, first.id, 'paid');
    const second = await open(id);
    await expect(beginPayment(run, bank, second.token, page)).rejects.toThrow('shop.payment_over');
    expect(await read(id)).toMatchObject({ status: 'confirmed', paid: 10_000_000n, owed: 0n });
  });

  it('that comes twice is shown as owed, also when the buyer never comes back', async () => {
    const { run, bank, as, boss, order, open, read, alerts, outOfTime } = await waiting(1);
    const { id } = await order();
    const first = await open(id);
    await beginPayment(run, bank, first.token, page);
    const second = await open(id);
    await beginPayment(run, bank, second.token, page);
    for (const one of [first, second]) await answerTest(run, one.id, 'paid');
    await outOfTime(id);
    await endWaiting(run, bank, id);
    expect(await read(id)).toMatchObject({
      status: 'confirmed',
      paid: 20_000_000n,
      owed: 10_000_000n,
    });
    expect(await alerts()).toEqual(['order_paid', 'order_problem']);
    const owing = () => as(boss, (s) => orders(s, { status: 'refund' }));
    expect(await owing()).toMatchObject([{ id, owed: 10_000_000n }]);
    const { version } = await read(id);
    const back = { nonce: crypto.randomUUID(), method: 'card' as const, note: 'دو بار پرداخت شد' };
    await as(boss, (s) => recordRefund(s, { id, version, amount: 10_000_000n, ...back }));
    expect(await owing()).toEqual([]);
  });

  it('that was given back does not count as paid', async () => {
    const { as, boss, order, read } = await waiting(1);
    const { id } = await order();
    const half = async () =>
      as(boss, async (s) => {
        const { version } = await lockOrder(s, id);
        const nonce = crypto.randomUUID();
        await recordPayment(s, { id, version, nonce, amount: 5_000_000n, method: 'cash' });
      });
    await half();
    const { version } = await read(id);
    const back = { nonce: crypto.randomUUID(), method: 'cash' as const, note: 'اشتباه' };
    await as(boss, (s) => recordRefund(s, { id, version, amount: 5_000_000n, ...back }));
    await half();
    expect(await read(id)).toMatchObject({ status: 'waiting', open: 5_000_000n });
    await half();
    expect(await read(id)).toMatchObject({ status: 'confirmed', open: 0n, owed: 0n });
  });

  it('does not bring back an order that a person has cancelled after the confirmation', async () => {
    const { run, bank, as, boss, order, open, read, shelf, variantId } = await waiting(1);
    const { id } = await order();
    const { id: paymentId, token } = await open(id);
    await beginPayment(run, bank, token, page);
    await as(boss, async (s) => confirmOrder(s, { id, version: (await lockOrder(s, id)).version }));
    const { version } = await read(id);
    await as(boss, (s) => cancelOrder(s, { id, version, reason: 'expired' }));
    await answerTest(run, paymentId, 'paid');
    expect(await checkPayment(run, bank, paymentId)).toBe('late');
    expect(await read(id)).toMatchObject({ status: 'cancelled', owed: 10_000_000n });
    expect(await shelf(variantId)).toEqual(holding(1));
  });

  it('shows a link only to whoever has it, and without the buyer', async () => {
    const { run, order, open, businessId } = await waiting(1);
    const other = await waiting(1);
    const { id } = await order();
    const { token } = await open(id);
    const shown = await run((s) => paymentByToken(s, token));
    expect(JSON.stringify(shown, (_, v) => (typeof v === 'bigint' ? String(v) : v))).not.toContain(
      'تهران',
    );
    await expect(run((s) => paymentByToken(s, token.slice(0, -1) + '_'))).rejects.toThrow(
      'not_found',
    );
    await expect(run((s) => paymentByToken(s, 'x'))).rejects.toThrow('not_found');
    await expect(other.run((s) => paymentByToken(s, token))).rejects.toThrow('not_found');
    const saved = await run(({ tx }) => tx.payment.findMany());
    expect(JSON.stringify(saved, (_, v) => (typeof v === 'bigint' ? String(v) : v))).not.toContain(
      token,
    );
    expect(businessId).not.toBe(other.businessId);
  });

  it('has no provider on a real server', () => {
    const run = () => Promise.reject(new Error('not used'));
    expect(onlineProvider(run, { NODE_ENV: 'production' })).toBeNull();
    expect(onlineProvider(run, { NODE_ENV: 'production', CRM_PILOT: 'on' })).toBeNull();
    // A server of the pilot never has the test bank, also when somebody opens the showcase there.
    expect(
      onlineProvider(run, { NODE_ENV: 'production', CRM_PILOT: 'on', CRM_SHOWCASE: 'on' }),
    ).toBeNull();
    expect(onlineProvider(run, { NODE_ENV: 'development' })?.name).toBe('test');
  });
});
