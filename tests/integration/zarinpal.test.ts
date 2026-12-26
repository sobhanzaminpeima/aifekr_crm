import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { paymentAccount, removeAccount, saveAccount } from '@/lib/invoices/account';
import { closeUnclear } from '@/lib/invoices/deposits';
import { makeLink, recordInvoicePayment } from '@/lib/invoices/money';
import { onlineProvider, payWay } from '@/lib/payment';
import { MOST, tryMerchant, zarinpal } from '@/lib/payment/zarinpal';
import { money } from '@/lib/money';
import { insertOrder, orderById, placeCore } from '@/lib/shop/orders';
import {
  beginPayment,
  checkPayment,
  makeOrderLink,
  paymentByToken,
  reconcile,
} from '@/lib/shop/payments';
import { quote } from '@/lib/shop/quote';
import { connect, testDatabase } from '../support/database';
import { fakeZarinpal, newOffice, proofOf } from '../support/invoice';

const db = testDatabase(12);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
  vi.stubEnv('CRM_ZARINPAL', 'sandbox');
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await db.close();
  await owner.end();
});
const page = 'https://crm.example/pay/x';
const last = (url: string) => url.split('/').at(-1)!;

async function connected() {
  const office = await newOffice(db, owner);
  const merchant = crypto.randomUUID();
  const bank = fakeZarinpal([merchant]);
  const { run, boss, system } = office;
  await run((s) => saveAccount(s, { merchantId: merchant, result: 'works' }, proofOf(boss)));
  const provider = zarinpal(system, 'sandbox', bank.request);
  const link = async (id: string, amount?: bigint) => {
    const at = await office.at(id);
    return run((s) => makeLink(s, { ...at, amount }));
  };
  const visit = async (token: string) => last(await beginPayment(system, provider, token, page));
  const check = (id: string) => checkPayment(system, provider, id);
  const tries = (paymentId: string) =>
    system(({ tx }) => tx.paymentTry.findMany({ where: { paymentId }, orderBy: { id: 'asc' } }));
  const events = () =>
    system(({ tx }) => tx.outboxEvent.findMany({ where: { topic: 'payment.check' } }));
  return { ...office, merchant, bank, provider, link, visit, check, tries, events };
}

describe('a payment at Zarinpal', () => {
  it('succeeds only after verify, once, whoever and however often asks', async () => {
    const { issued, link, visit, bank, check, read, merchant, alerts } = await connected();
    const { id } = await issued();
    const { id: paymentId, token } = await link(id);
    const reference = await visit(token);
    expect(bank.calls[0]).toMatchObject({
      method: 'request',
      body: {
        merchant_id: merchant,
        amount: 1_000_000,
        currency: 'IRR',
        callback_url: page,
        metadata: { order_id: paymentId },
      },
    });
    // The buyer calls the address of the return without having paid.
    expect(await check(paymentId)).toBe('pending');
    expect((await read(id)).paid).toBe(0n);
    bank.pay(reference);
    const all = await Promise.all(Array.from({ length: 8 }, () => check(paymentId)));
    expect(all).toContain('paid');
    expect(await check(paymentId)).toBe('paid');
    expect(await read(id)).toMatchObject({ paid: 1_000_000n, open: 0n, state: 'paid' });
    expect(await alerts()).toEqual(['payment_account_changed', 'invoice_paid']);
  });

  it('keeps the link usable after the buyer has cancelled', async () => {
    const { issued, link, visit, bank, check, read, tries } = await connected();
    const { id } = await issued();
    const { id: paymentId, token } = await link(id);
    bank.cancel(await visit(token));
    expect(await check(paymentId)).toBe('failed');
    expect((await read(id)).paid).toBe(0n);
    bank.pay(await visit(token));
    expect(await check(paymentId)).toBe('paid');
    expect((await tries(paymentId)).map((one) => one.state)).toEqual(['failed', 'paid']);
  });

  it('takes nothing while the bank does not answer, and finds the money later', async () => {
    const { issued, link, visit, bank, check, read } = await connected();
    const { id } = await issued();
    const { id: paymentId, token } = await link(id);
    bank.fail('all');
    await expect(visit(token)).rejects.toThrow('payment.unreachable');
    bank.fail(null);
    bank.pay(await visit(token));
    bank.fail('verify');
    expect(await check(paymentId)).toBe('pending');
    // The bank has taken it and our connection broke before the answer.
    bank.fail(null);
    bank.lose('verify');
    expect(await check(paymentId)).toBe('pending');
    expect((await read(id)).paid).toBe(0n);
    bank.lose(null);
    // Now it answers 101: verified before.
    expect(await check(paymentId)).toBe('paid');
    expect((await read(id)).paid).toBe(1_000_000n);
  });

  it('finds the money of a buyer who closed the browser', async () => {
    const { issued, link, visit, bank, read, system, provider, tries, events } = await connected();
    const { id } = await issued();
    const { id: paymentId, token } = await link(id);
    const reference = await visit(token);
    const [one] = await tries(paymentId);
    const waiting = await events();
    expect(waiting).toHaveLength(1);
    expect(waiting[0]!.payload).toEqual({ id: one!.id, round: 0 });
    await reconcile(system, provider, one!.id, 0);
    // Not paid yet: it is asked again later.
    expect(await events()).toHaveLength(2);
    bank.pay(reference);
    await reconcile(system, provider, one!.id, 1);
    expect((await read(id)).paid).toBe(1_000_000n);
    await reconcile(system, provider, one!.id, 1);
    expect((await read(id)).paid).toBe(1_000_000n);
    expect(await events()).toHaveLength(2);
  });

  it('closes a visit that nobody ever paid, and calls a person for one that nobody knows', async () => {
    const { issued, link, visit, bank, system, provider, tries, alerts } = await connected();
    for (const isDown of [false, true]) {
      const { id } = await issued();
      const { id: paymentId, token } = await link(id);
      await visit(token);
      const [one] = await tries(paymentId);
      if (isDown) bank.fail('all');
      await reconcile(system, provider, one!.id, 6);
      expect((await tries(paymentId))[0]!.state).toBe(isDown ? 'unclear' : 'left');
    }
    expect(await alerts()).toEqual(['payment_account_changed', 'invoice_problem']);
  });

  it('lets nobody pay again while the answer of the bank is lost, until a person closes it', async () => {
    const office = await connected();
    const { issued, link, visit, bank, system, provider, tries, run, check, read, member } = office;
    const { id } = await issued();
    const one = await link(id);
    bank.pay(await visit(one.token));
    bank.fail('verify');
    expect(await check(one.id)).toBe('pending');
    await expect(visit(one.token)).rejects.toThrow('shop.payment_pending');
    const next = await link(id);
    await expect(visit(next.token)).rejects.toThrow('shop.payment_pending');
    expect((await system((s) => paymentByToken(s, next.token))).claimedBy).toBe(one.id);
    const [lost] = await tries(one.id);
    // Only what nobody could clear up, and only by a person who may write down money.
    await expect(run((s) => closeUnclear(s, lost!.id))).rejects.toThrow('not_found');
    await reconcile(system, provider, lost!.id, 6);
    expect((await tries(one.id))[0]!.state).toBe('unclear');
    const seller = await member({ role: 'seller' });
    await expect(office.as(seller, (s) => closeUnclear(s, lost!.id))).rejects.toThrow(
      'access.denied',
    );
    await run((s) => closeUnclear(s, lost!.id));
    bank.fail(null);
    bank.pay(await visit(next.token));
    expect(await check(next.id)).toBe('paid');
    expect((await read(id)).paid).toBe(1_000_000n);
  });

  it('raises no alarm for a visit that was left before the payment', async () => {
    const { issued, link, visit, bank, system, provider, tries, check, alerts } = await connected();
    const { id } = await issued();
    const { id: paymentId, token } = await link(id);
    const [first, second] = [await visit(token), await visit(token)];
    bank.pay(second);
    expect(await check(paymentId)).toBe('paid');
    bank.cancel(first);
    const open = (await tries(paymentId)).find((one) => one.reference === first)!;
    if (open.state === 'open') await reconcile(system, provider, open.id, 6);
    expect((await tries(paymentId)).map((one) => one.state)).not.toContain('unclear');
    expect(await alerts()).toEqual(['payment_account_changed', 'invoice_paid']);
  });

  it('refuses another amount and calls a person', async () => {
    const { issued, link, visit, bank, check, read, alerts } = await connected();
    const { id } = await issued();
    const { id: paymentId, token } = await link(id);
    const reference = await visit(token);
    bank.pay(reference);
    bank.visits.get(reference)!.amount = 1_000;
    expect(await check(paymentId)).toBe('failed');
    expect(await read(id)).toMatchObject({ paid: 0n, open: 1_000_000n });
    expect(await alerts()).toContain('invoice_problem');
  });

  it('takes the money of one visit when a buyer pays in two windows', async () => {
    const { issued, link, visit, bank, check, read, tries } = await connected();
    const { id } = await issued();
    const { id: paymentId, token } = await link(id);
    const [first, second] = [await visit(token), await visit(token)];
    bank.pay(first);
    bank.pay(second);
    await Promise.all([check(paymentId), check(paymentId), check(paymentId)]);
    await check(paymentId);
    expect((await read(id)).paid).toBe(1_000_000n);
    // The other one was never verified, so the bank gives it back by itself.
    expect([...bank.visits.values()].map((one) => one.status).toSorted()).toEqual([
      'PAID',
      'VERIFIED',
    ]);
    expect((await tries(paymentId)).filter((one) => one.state === 'paid')).toHaveLength(1);
  });

  it('does not take the money of an old link when the invoice is paid already', async () => {
    const { issued, link, visit, bank, check, read, run, at, tries } = await connected();
    const { id } = await issued();
    const old = await link(id);
    const reference = await visit(old.token);
    const which = await at(id);
    await run((s) =>
      recordInvoicePayment(s, {
        ...which,
        nonce: crypto.randomUUID(),
        amount: 1_000_000n,
        method: 'cash',
      }),
    );
    bank.pay(reference);
    expect(await check(old.id)).toBe('failed');
    expect((await read(id)).paid).toBe(1_000_000n);
    expect(bank.visits.get(reference)!.status).toBe('PAID');
    expect((await tries(old.id))[0]!.state).toBe('left');
  });

  it('gives an old link no second life when there is a newer one', async () => {
    const { issued, link, visit, bank, check, read, system } = await connected();
    const { id } = await issued();
    const old = await link(id);
    const reference = await visit(old.token);
    const next = await link(id);
    await expect(visit(old.token)).rejects.toThrow('shop.payment_over');
    expect((await system((s) => paymentByToken(s, old.token))).isOver).toBe(true);
    // Whoever stood at the bank with the old one has still paid.
    bank.pay(reference);
    await expect(visit(next.token)).rejects.toThrow('shop.payment_over');
    expect(await check(old.id)).toBe('paid');
    expect((await read(id)).paid).toBe(1_000_000n);
  });

  it('cannot use the reference of one payment for another', async () => {
    const { issued, link, visit, provider, system } = await connected();
    const [one, two] = [await link((await issued()).id), await link((await issued()).id)];
    const reference = await visit(one.token);
    // The key of the table refuses it, whatever the provider says.
    const thief = { ...provider, start: async () => ({ reference, url: page }) };
    await expect(beginPayment(system, thief, two.token, page)).rejects.toThrow();
  });

  it('confirms an order in the same way', async () => {
    const office = await connected();
    const { goods, system, branchId, boss, contactId, as, bank, visit, check, run } = office;
    const { variantId } = await goods(1);
    const order = await system(async (s) =>
      placeCore(
        s,
        await insertOrder(
          s,
          { channel: 'telegram', branchId, ownerId: boss, contactId },
          { name: 'خریدار', phone: null, address: 'تهران', postalCode: null, note: '' },
          await quote(s, [{ variantId, quantity: 1 }]),
        ),
        30,
      ),
    );
    const link = await run((s) => makeOrderLink(s, { id: order.id, version: order.version }));
    bank.pay(await visit(link.token));
    await Promise.all([check(link.id), check(link.id)]);
    expect(await as(boss, (s) => orderById(s, order.id))).toMatchObject({
      status: 'confirmed',
      paid: 10_000_000n,
    });
  });
});

describe('the merchant id of a business', () => {
  it('is the only one that is used, and without one nobody can pay', async () => {
    const [one, two] = [await connected(), await connected()];
    const { id } = await two.issued();
    const { token } = await two.link(id);
    await two.visit(token);
    expect(two.bank.calls.every(({ body }) => body.merchant_id === two.merchant)).toBe(true);
    // The bank of the first business does not know this id and says so.
    const wrong = zarinpal(two.system, 'sandbox', one.bank.request);
    await expect(beginPayment(two.system, wrong, token, page)).rejects.toThrow(
      'payment.account_refused',
    );
    expect(one.bank.visits.size).toBe(0);
    // From now on it is closed, until somebody writes down the right one.
    await expect(two.visit(token)).rejects.toThrow('payment.no_account');
    await expect(two.link(id)).rejects.toThrow('payment.no_account');
    expect(await one.system(payWay)).toBe('zarinpal-sandbox');

    const none = await newOffice(db, owner);
    const invoice = await none.issued();
    const at = await none.at(invoice.id);
    await expect(none.run((s) => makeLink(s, at))).rejects.toThrow('payment.no_account');
    expect(await none.system(payWay)).toBeNull();
  });

  it('tells the owners when the gateway refuses it, and stays when only an address is wrong', async () => {
    const { issued, link, visit, bank, alerts, system } = await connected();
    const { token } = await link((await issued()).id);
    bank.refuse(-14);
    for (let round = 0; round < 2; round += 1)
      await expect(visit(token)).rejects.toThrow('payment.account_refused');
    expect(await system(payWay)).toBe('zarinpal-sandbox');
    // Once a day, not for each customer.
    expect(await alerts()).toEqual(['payment_account_changed', 'payment_account_refused']);
    bank.refuse(-11);
    await expect(visit(token)).rejects.toThrow('payment.account_refused');
    expect(await system(payWay)).toBeNull();
    expect(await alerts()).toHaveLength(3);
  });

  it('that only the sandbox has tried takes no real money', async () => {
    const { system, run } = await connected();
    const live = { NODE_ENV: 'production', CRM_ZARINPAL: 'live' };
    expect(await system((s) => payWay(s, live))).toBeNull();
    vi.stubEnv('CRM_ZARINPAL', 'live');
    expect((await run(paymentAccount)).account!.status).toBe('new');
    vi.stubEnv('CRM_ZARINPAL', 'sandbox');
    expect((await run(paymentAccount)).account!.status).toBe('works');
  });

  it('is kept only encrypted, and what was begun with an old one is still found', async () => {
    const { run, boss, merchant, issued, link, visit, bank, check, read, system } =
      await connected();
    const rows = await system(({ tx }) => tx.paymentAccount.findMany());
    expect(JSON.stringify(rows)).not.toContain(merchant);
    expect(rows[0]!.hint).toBe(merchant.slice(-4));
    const { id } = await issued();
    const { id: paymentId, token } = await link(id);
    bank.pay(await visit(token));
    await run((s) =>
      saveAccount(s, { merchantId: crypto.randomUUID(), result: 'works' }, proofOf(boss)),
    );
    expect(await check(paymentId)).toBe('paid');
    expect((await read(id)).paid).toBe(1_000_000n);
    await run((s) => removeAccount(s, proofOf(boss)));
    expect(await system(payWay)).toBeNull();
  });

  it('changes only with a fresh proof of a person who may do it', async () => {
    const { run, boss, as, member } = await connected();
    const input = { merchantId: crypto.randomUUID(), result: 'works' as const };
    const clerk = await member({ role: 'accountant' });
    await expect(run((s) => saveAccount(s, input, proofOf(clerk)))).rejects.toThrow('proof.needed');
    await expect(as(clerk, (s) => saveAccount(s, input, proofOf(clerk)))).rejects.toThrow(
      'access.denied',
    );
    await expect(
      run((s) => saveAccount(s, { ...input, result: 'refused' }, proofOf(boss))),
    ).rejects.toThrow('payment.account_refused');
  });

  it('is tried with a payment that nobody pays', async () => {
    const id = crypto.randomUUID();
    const bank = fakeZarinpal([id]);
    expect(await tryMerchant('sandbox', id, page, bank.request)).toBe('works');
    expect(await tryMerchant('sandbox', crypto.randomUUID(), page, bank.request)).toBe('refused');
    bank.fail('all');
    expect(await tryMerchant('sandbox', id, page, bank.request)).toBe('unknown');
  });
});

it('knows the limits of one payment and only rials', async () => {
  const { provider } = await connected();
  const start = (amount: bigint, currency: 'IRR' | 'USD' = 'IRR') =>
    provider.start({ paymentId: crypto.randomUUID(), amount: money(amount, currency), page });
  await expect(start(MOST + 10n)).rejects.toThrow('payment.too_large');
  await expect(start(10n)).rejects.toThrow('payment.amount');
  await expect(start(10_000n, 'USD')).rejects.toThrow('payment.amount');
});

it('is off without the switch, and never mixes the test bank with a real one', () => {
  const run = (() => Promise.reject(new Error('no'))) as never;
  expect(onlineProvider(run, { NODE_ENV: 'production' })).toBeNull();
  expect(onlineProvider(run, { CRM_ZARINPAL: 'live' })?.name).toBe('zarinpal');
  expect(onlineProvider(run, { CRM_ZARINPAL: 'sandbox' })?.name).toBe('zarinpal-sandbox');
});
