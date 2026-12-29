import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { balanceOf } from '@/lib/invoices/balance';
import { addCheque, cheques, dues, moveCheque } from '@/lib/invoices/cheques';
import { contractById, createContract, editContract, moveContract } from '@/lib/invoices/contracts';
import { addDeposit, deposits, matchDeposit } from '@/lib/invoices/deposits';
import {
  createInvoice,
  creditInvoice,
  debts,
  dropInvoice,
  editInvoice,
  invoiceOfOrder,
  invoices,
  issueInvoice,
} from '@/lib/invoices/invoices';
import {
  dropPlan,
  makeLink,
  planInvoice,
  recordInvoicePayment,
  recordInvoiceRefund,
} from '@/lib/invoices/money';
import {
  answerQuote,
  convertQuote,
  createQuote,
  editQuote,
  quoteById,
  sendQuote,
} from '@/lib/invoices/quotes';
import { saveMoneySetting, readMoneySetting } from '@/lib/invoices/setting';
import { fakeTaxSystem, queueTax, sendTax } from '@/lib/invoices/tax';
import { switchModule } from '@/lib/business/modules';
import {
  cancelOrder,
  confirmOrder,
  createOrder,
  editDraft,
  orderById,
  placeOrder,
} from '@/lib/shop/orders';
import { recordPayment } from '@/lib/shop/payments';
import { recordRefund } from '@/lib/shop/returns';
import { giveRecords } from '@/lib/staff/transfer';
import { editVariants } from '@/lib/shop/catalog';
import { addDays } from '@/lib/time';
import { connect, testDatabase } from '../support/database';
import { newOffice, type Office } from '../support/invoice';
import { inBusiness } from '../support/members';

const db = testDatabase(20);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
});
afterAll(async () => {
  await db.close();
  await owner.end();
});
/** The same input without one field, for a form that does not know it. */
const without = <T extends object, K extends keyof T>(from: T, key: K): Omit<T, K> => {
  const rest: Partial<T> = { ...from };
  delete rest[key];
  return rest as Omit<T, K>;
};
const nonce = () => crypto.randomUUID();
const pay = async (office: Office, id: string, amount: bigint, key = nonce()) => {
  const at = await office.at(id);
  return office.run((s) =>
    recordInvoicePayment(s, { ...at, nonce: key, amount, method: 'transfer' }),
  );
};

describe('the number of an invoice', () => {
  it('has no gap and no twin when many people issue at the same time', async () => {
    const { run, draft, member, as, system } = await newOffice(db, owner);
    const other = await member({ role: 'accountant' });
    const made = await Promise.all(
      Array.from({ length: 24 }, () => run((s) => createInvoice(s, draft()))),
    );
    // A draft that is thrown away and an issue that fails leave no hole.
    const [dropped, ...rest] = made;
    await run((s) => dropInvoice(s, dropped!));
    const results = await Promise.allSettled(
      rest.map((one, index) => {
        const work = (s: Parameters<Parameters<typeof run>[0]>[0]) =>
          issueInvoice(s, one).then((done) => {
            if (index % 5 === 4) throw new Error('the page broke after the number was taken');
            return done;
          });
        return index % 2 ? as(other, work) : run(work);
      }),
    );
    const numbers = results
      .flatMap((one) => (one.status === 'fulfilled' ? [one.value.number] : []))
      .toSorted((a, b) => a - b);
    expect(numbers).toEqual(Array.from({ length: 19 }, (_, index) => index + 1));
    const rows = await system(({ tx }) => tx.invoice.findMany({ where: { status: 'issued' } }));
    expect(rows).toHaveLength(19);
  });

  it('starts again in a new year and counts credit notes on their own', async () => {
    const { run, issued, at, read, businessId } = await newOffice(db, owner);
    const first = await issued();
    await inBusiness(owner, businessId, () =>
      owner.query(
        `insert into "InvoiceSeries" ("businessId", "kind", "year", "next") values ($1, 'invoice', $2, 77)`,
        [businessId, first.year - 1],
      ),
    );
    expect((await issued()).number).toBe(2);
    const { lines } = await read(first.id);
    const which = await at(first.id);
    const creditId = await run((s) =>
      creditInvoice(s, {
        ...which,
        nonce: nonce(),
        reason: 'اشتباه',
        lines: [{ lineId: lines[0]!.id, quantity: 1 }],
      }),
    );
    expect(await read(creditId)).toMatchObject({ kind: 'credit', number: 1, year: first.year });
  });
});

describe('an issued invoice', () => {
  it('does not change, neither through the program nor behind its back', async () => {
    const { run, issued, at, draft, businessId } = await newOffice(db, owner);
    const { id } = await issued();
    const which = await at(id);
    const content = without(draft({ note: 'دیگر' }), 'contactId');
    await expect(run((s) => editInvoice(s, { ...content, ...which }))).rejects.toThrow(
      'invoice.issued',
    );
    await expect(run((s) => dropInvoice(s, which))).rejects.toThrow('invoice.issued');
    await expect(run((s) => issueInvoice(s, which))).rejects.toThrow('invoice.issued');
    for (const sql of [
      `update "Invoice" set "total" = 1 where "id" = $1`,
      `update "Invoice" set "buyer" = '{}' where "id" = $1`,
      `update "Invoice" set "number" = 99 where "id" = $1`,
      `update "Invoice" set "status" = 'draft' where "id" = $1`,
      `delete from "Invoice" where "id" = $1`,
      `update "InvoiceLine" set "unitPrice" = 1 where "invoiceId" = $1`,
      `delete from "InvoiceLine" where "invoiceId" = $1`,
    ])
      await expect(
        inBusiness(owner, businessId, () => owner.query(sql, [id])),
        sql,
      ).rejects.toThrow();
  });

  it('is corrected by credit notes, never by more than it was', async () => {
    const { run, issued, at, read, line } = await newOffice(db, owner);
    const { id } = await issued({
      lines: [{ ...line(1_000_000n, 3), taxRate: 1000 }],
      hand: { kind: 'amount', value: 100_000n },
      shipping: 50_000n,
    });
    const { lines, total } = await read(id);
    const credit = async (quantity: number, shipping = false, key = nonce()) => {
      const which = await at(id);
      return run((s) =>
        creditInvoice(s, {
          ...which,
          nonce: key,
          reason: 'برگشت کالا',
          lines: quantity ? [{ lineId: lines[0]!.id, quantity }] : [],
          shipping,
        }),
      );
    };
    const key = nonce();
    const one = await credit(1, false, key);
    expect(await credit(1, false, key)).toBe(one);
    await expect(credit(3)).rejects.toThrow('invoice.credit_too_much');
    await credit(2, true);
    await expect(credit(0, true)).rejects.toThrow('invoice.nothing');
    expect(await read(id)).toMatchObject({ credited: total, open: 0n, state: 'credited' });
  });
});

it('always agrees: invoice, credit notes, payments and balance, in any order', async () => {
  const office = await newOffice(db, owner);
  const { run, issued, at, read, line, system } = office;
  // The same steps on every run; another number finds other ones.
  let seed = 20_261_226;
  const random = (max: number) => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return Math.floor((seed / 2_147_483_648) * max);
  };
  for (let round = 0; round < 12; round += 1) {
    const { id } = await issued({
      lines: Array.from({ length: 1 + random(3) }, () => ({
        ...line(BigInt(1 + random(900)) * 10_010n, 1 + random(7)),
        taxRate: [0, 900, 1000][random(3)]!,
        taxIncluded: random(2) === 1,
      })),
      hand: random(2) ? { kind: 'percent', value: BigInt(1 + random(3000)) } : null,
      shipping: BigInt(random(9)) * 10_000n,
    });
    const start = await read(id);
    for (let step = 0; step < 10; step += 1) {
      const now = await read(id);
      const which = await at(id);
      const part = (max: bigint) =>
        max / 10n > 0n ? BigInt(1 + random(Number(max / 10n))) * 10n : 0n;
      const kind = random(3);
      if (kind === 0 && now.open > 0n) await pay(office, id, part(now.open));
      if (kind === 1 && now.paid > now.refunded) {
        const amount = part(now.paid - now.refunded);
        await run((s) =>
          recordInvoiceRefund(s, { ...which, nonce: nonce(), amount, method: 'cash', note: 'x' }),
        );
      }
      if (kind === 2) {
        const left = now.lines.filter((one) => one.credited < one.quantity);
        const one = left[random(Math.max(left.length, 1))];
        if (one)
          await run((s) =>
            creditInvoice(s, {
              ...which,
              nonce: nonce(),
              reason: 'x',
              lines: [{ lineId: one.id, quantity: 1 + random(one.quantity - one.credited) }],
            }),
          );
      }
      const after = await read(id);
      const sums = await system(async ({ tx }) => ({
        paid:
          (
            await tx.payment.aggregate({
              where: { invoiceId: id, status: 'verified' },
              _sum: { amount: true },
            })
          )._sum.amount ?? 0n,
        refunded:
          (await tx.refund.aggregate({ where: { invoiceId: id }, _sum: { amount: true } }))._sum
            .amount ?? 0n,
        credited:
          (
            await tx.invoice.aggregate({
              where: { sourceId: id, status: 'issued' },
              _sum: { total: true },
            })
          )._sum.total ?? 0n,
        lines:
          (await tx.invoiceLine.aggregate({ where: { invoiceId: id }, _sum: { total: true } }))._sum
            .total ?? 0n,
      }));
      expect(after).toMatchObject({
        paid: sums.paid,
        refunded: sums.refunded,
        credited: sums.credited,
        total: start.total,
      });
      expect(sums.lines + after.shipping).toBe(after.total);
      const balance = balanceOf(after);
      expect(balance).toBe(after.total - sums.credited - sums.paid + sums.refunded);
      expect(after.open - after.owed).toBe(balance);
      expect(sums.credited <= after.total && sums.refunded <= sums.paid).toBe(true);
    }
  }
}, 60_000);

describe('money by hand', () => {
  it('counts once for each press of the button, and never more than is open', async () => {
    const office = await newOffice(db, owner);
    const { issued, read, run, at } = office;
    const { id } = await issued();
    const key = nonce();
    const which = await at(id);
    const once = () =>
      run((s) =>
        recordInvoicePayment(s, { ...which, nonce: key, amount: 400_000n, method: 'cash' }),
      );
    const ids = await Promise.all([once(), once(), once()]);
    expect(new Set(ids).size).toBe(1);
    expect(await read(id)).toMatchObject({ paid: 400_000n, open: 600_000n, state: 'part' });
    await expect(pay(office, id, 700_000n)).rejects.toThrow('shop.paid_too_much');
    await expect(
      run((s) =>
        recordInvoicePayment(s, { ...which, nonce: nonce(), amount: 10n, method: 'cash' }),
      ),
    ).rejects.toThrow('crm.conflict');
  });

  it('is the money of the order too, on both sides', async () => {
    const office = await newOffice(db, owner);
    const { goods, contactId, run, read, at } = office;
    const { variantId } = await goods(5);
    const { id: orderId } = await run((s) =>
      createOrder(s, { contactId, lines: [{ variantId, quantity: 2 }], place: true }),
    );
    const order = () => run((s) => orderById(s, orderId));
    await expect(run((s) => invoiceOfOrder(s, orderId))).rejects.toThrow('invoice.order_open');
    const placed = await order();
    await run((s) => confirmOrder(s, { id: orderId, version: placed.version }));
    const made = await run((s) => invoiceOfOrder(s, orderId));
    expect((await run((s) => invoiceOfOrder(s, orderId))).id).toBe(made.id);
    await run((s) => issueInvoice(s, made));
    await pay(office, made.id, 5_000_000n);
    expect((await order()).paid).toBe(5_000_000n);
    const now = await order();
    await run((s) =>
      recordPayment(s, {
        id: orderId,
        version: now.version,
        nonce: nonce(),
        amount: 15_000_000n,
        method: 'cash',
      }),
    );
    expect(await read(made.id)).toMatchObject({ paid: 20_000_000n, state: 'paid' });
    const { version } = await order();
    await run((s) =>
      recordRefund(s, {
        id: orderId,
        version,
        nonce: nonce(),
        amount: 1_000_000n,
        method: 'cash',
        note: 'x',
      }),
    );
    expect(await read(made.id)).toMatchObject({ refunded: 1_000_000n, open: 1_000_000n });
    const which = await at(made.id);
    await run((s) =>
      recordInvoiceRefund(s, {
        ...which,
        nonce: nonce(),
        amount: 2_000_000n,
        method: 'cash',
        note: 'x',
      }),
    );
    expect((await order()).refunded).toBe(3_000_000n);
  });
});

describe('instalments', () => {
  it('fill in the order of their days, and decide when the invoice is late', async () => {
    const office = await newOffice(db, owner);
    const { issued, at, run, read, businessId, line } = office;
    const { id } = await issued({ lines: [line(9_000_000n)] });
    await pay(office, id, 3_000_000n);
    const { today } = await read(id);
    const parts = [30, 60, 90].map((days) => ({ dueOn: addDays(today, days), amount: 2_000_000n }));
    let which = await at(id);
    await expect(
      run((s) => planInvoice(s, { ...which, parts: parts.slice(0, 2) })),
    ).rejects.toThrow('invoice.plan_sum');
    await run((s) => planInvoice(s, { ...which, parts }));
    await pay(office, id, 2_500_000n);
    expect((await read(id)).instalments.map(({ left, state }) => [left, state])).toEqual([
      [0n, 'paid'],
      [1_500_000n, 'open'],
      [2_000_000n, 'open'],
    ]);
    expect((await read(id)).nextDue).toBe(parts[1]!.dueOn);
    await inBusiness(owner, businessId, () =>
      owner.query(`update "Instalment" set "dueOn" = "dueOn" - 61 where "invoiceId" = $1`, [id]),
    );
    expect((await read(id)).state).toBe('overdue');
    expect(await run((s) => invoices(s, { state: 'overdue' }))).toHaveLength(1);
    expect(await run((s) => debts(s))).toMatchObject({
      open: 3_500_000n,
      overdue: 3_500_000n,
      late: 1,
    });
    which = await at(id);
    await run((s) => dropPlan(s, which));
    expect((await read(id)).instalments).toEqual([]);
  });
});

describe('a cheque', () => {
  const paper = { direction: 'received' as const, number: '۱۲۳۴۵۶', bank: 'ملت', holder: 'خریدار' };
  it('goes its way, and its money is written down once when it is cleared', async () => {
    const { issued, run, read, alerts } = await newOffice(db, owner);
    const { id: invoiceId } = await issued();
    const { today } = await read(invoiceId);
    const add = (more: object = {}) =>
      run((s) =>
        addCheque(s, {
          ...paper,
          amount: 1_000_000n,
          dueOn: addDays(today, 3),
          invoiceId,
          ...more,
        }),
      );
    const id = await add({ sayad: '1234567812345678' });
    await expect(add({ sayad: '1234 5678 1234 5678', number: '9' })).rejects.toThrow(
      'cheque.twice',
    );
    const step = async (to: 'deposited' | 'bounced' | 'cleared' | 'returned', reason?: string) => {
      const [row] = await run((s) => cheques(s));
      return run((s) => moveCheque(s, { id, version: row!.version, to, reason }));
    };
    await expect(step('bounced', 'x')).rejects.toThrow('cheque.way');
    await step('deposited');
    await expect(step('bounced')).rejects.toThrow('cheque.reason');
    await step('bounced', 'کسری موجودی');
    expect(await alerts()).toEqual(['invoice_problem']);
    expect((await read(invoiceId)).paid).toBe(0n);
    await step('deposited');
    await step('cleared');
    expect(await read(invoiceId)).toMatchObject({ paid: 1_000_000n, state: 'paid' });
    await expect(step('returned')).rejects.toThrow('cheque.way');
    expect((await read(invoiceId)).payments).toMatchObject([
      { method: 'cheque', provider: 'cheque', receipt: '123456' },
    ]);
  });

  it('brings its money also when the invoice of an order was paid meanwhile', async () => {
    const office = await newOffice(db, owner);
    const { goods, contactId, run, read } = office;
    const { variantId } = await goods(5);
    const { id: orderId } = await run((s) =>
      createOrder(s, { contactId, lines: [{ variantId, quantity: 1 }], place: true }),
    );
    const { version } = await run((s) => orderById(s, orderId));
    await run((s) => confirmOrder(s, { id: orderId, version }));
    const made = await run((s) => invoiceOfOrder(s, orderId));
    await run((s) => issueInvoice(s, made));
    const { today } = await read(made.id);
    const id = await run((s) =>
      addCheque(s, { ...paper, amount: 10_000_000n, dueOn: today, invoiceId: made.id }),
    );
    await pay(office, made.id, 10_000_000n);
    await run((s) => moveCheque(s, { id, version: 1, to: 'cleared' }));
    expect(await read(made.id)).toMatchObject({
      paid: 20_000_000n,
      owed: 10_000_000n,
      state: 'refund',
    });
  });

  it('and a deposit bring their money also when the order was cancelled meanwhile', async () => {
    const office = await newOffice(db, owner);
    const { goods, contactId, run, read, alerts } = office;
    const { variantId } = await goods(5);
    const { id: orderId } = await run((s) =>
      createOrder(s, { contactId, lines: [{ variantId, quantity: 1 }], place: true }),
    );
    const at = async () => ({
      id: orderId,
      version: (await run((s) => orderById(s, orderId))).version,
    });
    let which = await at();
    await run((s) => confirmOrder(s, which));
    const made = await run((s) => invoiceOfOrder(s, orderId));
    await run((s) => issueInvoice(s, made));
    const { today } = await read(made.id);
    const id = await run((s) =>
      addCheque(s, { ...paper, amount: 4_000_000n, dueOn: today, invoiceId: made.id }),
    );
    which = await at();
    await run((s) => cancelOrder(s, { ...which, reason: 'x' }));
    await expect(pay(office, made.id, 1_000_000n)).rejects.toThrow('crm.conflict');
    await run((s) => moveCheque(s, { id, version: 1, to: 'cleared' }));
    const depositId = await run((s) =>
      addDeposit(s, { nonce: nonce(), amount: 6_000_000n, paidOn: today }),
    );
    await run((s) => matchDeposit(s, { id: depositId, version: 1, invoiceId: made.id }));
    expect(await read(made.id)).toMatchObject({
      paid: 10_000_000n,
      order: { status: 'cancelled' },
    });
    expect((await alerts()).filter((kind) => kind === 'order_problem')).toHaveLength(2);
  });

  it('is not written down again after it was cleared, with or without its Sayad number', async () => {
    const { run, contactId, read, issued } = await newOffice(db, owner);
    const { today } = await read((await issued()).id);
    const add = (more: object = {}) =>
      run((s) => addCheque(s, { ...paper, contactId, amount: 1_000_000n, dueOn: today, ...more }));
    const sayad = '1234567812345678';
    const id = await add({ sayad });
    await run((s) => moveCheque(s, { id, version: 1, to: 'cleared' }));
    await expect(add()).rejects.toThrow('cheque.twice');
    await expect(add({ sayad })).rejects.toThrow('cheque.twice');
    // The same number of another account at the same bank.
    await add({ sayad: '8765432187654321' });
  });

  it('stands in the calendar beside the instalments', async () => {
    const { issued, run, read, at, contactId } = await newOffice(db, owner);
    const { id } = await issued();
    const { today } = await read(id);
    const which = await at(id);
    const parts = [1, 40].map((days) => ({ dueOn: addDays(today, days), amount: 500_000n }));
    await run((s) => planInvoice(s, { ...which, parts }));
    await run((s) =>
      addCheque(s, { ...paper, contactId, amount: 700_000n, dueOn: addDays(today, 2) }),
    );
    const found = await run((s) => dues(s, { from: today, to: addDays(today, 10) }));
    expect(found.map(({ kind, amount }) => [kind, amount])).toEqual([
      ['instalment', 500_000n],
      ['received', 700_000n],
    ]);
  });
});

describe('a quote', () => {
  it('keeps every version that the customer has received', async () => {
    const { run, draft, line } = await newOffice(db, owner);
    const content = without(draft(), 'dueOn');
    const { id } = await run((s) => createQuote(s, { ...content, title: 'تجهیز' }));
    const read = (round?: number) => run((s) => quoteById(s, id, round));
    const which = async () => ({ id, version: (await read()).version });
    let at = await which();
    await run((s) => sendQuote(s, at));
    at = await which();
    const next = without(content, 'contactId');
    await run((s) => editQuote(s, { ...next, ...at, title: 'تجهیز', lines: [line(2_000_000n)] }));
    expect(await read()).toMatchObject({ round: 2, state: 'draft', shown: { total: 2_000_000n } });
    expect((await read(1)).shown).toMatchObject({ total: 1_000_000n });
    at = await which();
    await expect(run((s) => convertQuote(s, { ...at, to: 'invoice' }))).rejects.toThrow(
      'quote.closed',
    );
    await run((s) => sendQuote(s, at));
    at = await which();
    await run((s) => answerQuote(s, { ...at, accepted: true }));
    at = await which();
    const made = await run((s) => convertQuote(s, { ...at, to: 'invoice' }));
    await expect(run((s) => convertQuote(s, { ...at, to: 'invoice' }))).rejects.toThrow(
      'crm.conflict',
    );
    expect(await read()).toMatchObject({ state: 'converted', invoice: { id: made.id } });
  });

  it('becomes an order at the prices that were promised', async () => {
    const { run, draft, goods } = await newOffice(db, owner);
    const { variantId, id: productId } = await goods(5);
    const content = without(
      draft({
        lines: [{ title: 'مانتو', variantId, quantity: 2, unitPrice: 9_500_000n }],
      }),
      'dueOn',
    );
    const { id } = await run((s) => createQuote(s, { ...content, title: 'مانتو' }));
    const version = async () => (await run((s) => quoteById(s, id))).version;
    let at = { id, version: await version() };
    await run((s) => sendQuote(s, at));
    await run((s) => editVariants(s, { productId, changes: [{ variantId, price: 20_000_000n }] }));
    at = { id, version: await version() };
    const made = await run((s) => convertQuote(s, { ...at, to: 'order' }));
    const order = () => run((s) => orderById(s, made.id));
    expect(await order()).toMatchObject({ status: 'draft', total: 19_000_000n });
    // The shop asks for more today. The promise counts until somebody changes the goods by hand.
    const first = await order();
    expect(await run((s) => placeOrder(s, { id: made.id, version: first.version }))).toEqual({
      changed: false,
    });
    expect(await order()).toMatchObject({ status: 'waiting', total: 19_000_000n });
    expect((await order()).lines[0]!.unitPrice).toBe(9_500_000n);
  });

  it('gives up its prices only when somebody changes the order by hand', async () => {
    const { run, draft, goods } = await newOffice(db, owner);
    const { variantId } = await goods(5);
    const lines = [{ title: 'مانتو', variantId, quantity: 2, unitPrice: 9_500_000n }];
    const content = without(draft({ lines }), 'dueOn');
    const { id } = await run((s) => createQuote(s, { ...content, title: 'مانتو' }));
    await run(async (s) => sendQuote(s, { id, version: (await quoteById(s, id)).version }));
    const made = await run(async (s) =>
      convertQuote(s, { id, version: (await quoteById(s, id)).version, to: 'order' }),
    );
    const at = async () => ({
      id: made.id,
      version: (await run((s) => orderById(s, made.id))).version,
    });
    const which = await at();
    await run((s) => editDraft(s, { ...which, lines: [{ variantId, quantity: 1 }] }));
    const now = await at();
    expect(await run((s) => placeOrder(s, now))).toEqual({ changed: false });
    expect((await run((s) => orderById(s, made.id))).total).toBe(10_000_000n);
  });

  it('can be used again after its draft invoice was thrown away', async () => {
    const { run, draft } = await newOffice(db, owner);
    const { id } = await run((s) =>
      createQuote(s, { ...without(draft(), 'dueOn'), title: 'خدمات' }),
    );
    const convert = () =>
      run(async (s) =>
        convertQuote(s, { id, version: (await quoteById(s, id)).version, to: 'invoice' }),
      );
    await run((s) => sendQuote(s, { id, version: 1 }));
    const first = await convert();
    await expect(convert()).rejects.toThrow('quote.closed');
    await run((s) => dropInvoice(s, { id: first.id, version: 1 }));
    expect((await run((s) => quoteById(s, id))).state).toBe('accepted');
    expect((await convert()).id).not.toBe(first.id);
  });

  it('expires by itself, and free text cannot become an order', async () => {
    const { run, draft, businessId } = await newOffice(db, owner);
    const content = without(draft(), 'dueOn');
    const { id } = await run((s) => createQuote(s, { ...content, title: 'x' }));
    await run((s) => sendQuote(s, { id, version: 1 }));
    const { version } = await run((s) => quoteById(s, id));
    await expect(run((s) => convertQuote(s, { id, version, to: 'order' }))).rejects.toThrow(
      'quote.not_goods',
    );
    await inBusiness(owner, businessId, () =>
      owner.query(`update "Quote" set "validUntil" = current_date - 3 where "id" = $1`, [id]),
    );
    expect((await run((s) => quoteById(s, id))).state).toBe('expired');
    await expect(run((s) => convertQuote(s, { id, version, to: 'invoice' }))).rejects.toThrow(
      'quote.expired',
    );
    await expect(run((s) => answerQuote(s, { id, version, accepted: true }))).rejects.toThrow(
      'quote.expired',
    );
  });

  it('asks for the right to give a discount, also when only the price is lower', async () => {
    const { as, member, goods, customer, branchId } = await newOffice(db, owner);
    const seller = await member({ role: 'seller', branches: [branchId] });
    const contact = await customer(seller);
    const { variantId } = await goods(3);
    const make = (unitPrice: bigint) =>
      as(seller, (s) =>
        createQuote(s, {
          contactId: contact.id,
          title: 'x',
          buyer: { name: 'x' },
          lines: [{ title: 'x', variantId, quantity: 1, unitPrice }],
        }),
      );
    await make(10_000_000n);
    await expect(make(1_000_000n)).rejects.toThrow('access.denied');
  });
});

describe('a contract', () => {
  it('fills its places, keeps what was sent, and ends with the signature on paper', async () => {
    const { run, contactId } = await newOffice(db, owner);
    const body = '{{customer}} و {{business}}: {{موضوع}}';
    const { id } = await run((s) => createContract(s, { contactId, title: 'خدمات', body }));
    const read = (round?: number) => run((s) => contractById(s, id, round));
    expect((await read()).shown).toMatchObject({ missing: ['موضوع'] });
    await expect(run((s) => moveContract(s, { id, version: 1, to: 'sent' }))).rejects.toThrow(
      'contract.places',
    );
    await run((s) =>
      editContract(s, {
        id,
        version: 1,
        title: 'خدمات',
        body,
        values: { موضوع: 'طراحی {{customer}}' },
      }),
    );
    const { version, shown } = await read();
    expect(shown.text).toMatch(/^مشتری نمونه و .+: طراحی \{\{customer\}\}$/);
    await run((s) => moveContract(s, { id, version, to: 'sent' }));
    const sent = await read();
    await run((s) =>
      editContract(s, {
        id,
        version: sent.version,
        title: 'خدمات',
        body: body + '.',
        values: { موضوع: 'چاپ' },
      }),
    );
    expect(await read()).toMatchObject({ round: 2, status: 'draft' });
    expect((await read(1)).shown.text).toBe(shown.text);
    let now = await read();
    await run((s) => moveContract(s, { id, version: now.version, to: 'sent' }));
    now = await read();
    await run((s) => moveContract(s, { id, version: now.version, to: 'signed' }));
    now = await read();
    await expect(
      run((s) => editContract(s, { id, version: now.version, title: 'x', body: 'x' })),
    ).rejects.toThrow('contract.closed');
  });
});

describe('a deposit', () => {
  it('finds its invoice, goes there once, and is not written down twice', async () => {
    const { run, issued, read, line } = await newOffice(db, owner);
    const one = await issued({ lines: [line(2_000_000n)] });
    const two = await issued({ lines: [line(2_000_000n)] });
    const { today } = await read(one.id);
    const input = {
      amount: 2_000_000n,
      paidOn: today,
      trace: '۷۷۸۸',
      text: `فاکتور ${two.year}-${two.number}`,
    };
    const id = await run((s) => addDeposit(s, { ...input, nonce: nonce() }));
    await expect(run((s) => addDeposit(s, { ...input, nonce: nonce() }))).rejects.toThrow(
      'deposit.twice',
    );
    const [row] = await run((s) => deposits(s));
    expect(row!.found.map((found) => [found.id, found.why])).toEqual([
      [two.id, 'number'],
      [one.id, 'amount'],
    ]);
    const match = () => run((s) => matchDeposit(s, { id, version: 1, invoiceId: two.id }));
    const results = await Promise.allSettled([match(), match()]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect((await read(two.id)).paid).toBe(2_000_000n);
    expect((await read(one.id)).paid).toBe(0n);
  });
});

describe('the tax system', () => {
  const seller = {
    name: 'فروشگاه',
    phone: '',
    nationalId: '10101010101',
    economicCode: '411111111111',
    address: 'تهران',
    postalCode: '1234567890',
  };
  it('is off, says what is missing, and answers once from the queue', async () => {
    const { run, issued, system, read } = await newOffice(db, owner);
    const bare = await issued();
    await expect(run((s) => queueTax(s, bare.id, null))).rejects.toThrow('tax.off');
    expect(await run((s) => queueTax(s, bare.id, fakeTaxSystem))).toEqual([
      'seller_id',
      'seller_economic',
      'seller_postal',
    ]);
    const { version } = await run((s) => readMoneySetting(s));
    await run((s) =>
      saveMoneySetting(s, {
        version,
        seller,
        footer: '',
        quoteDays: 10,
        dueDays: 5,
        linkDays: 2,
        remindDays: 3,
      }),
    );
    // The paper keeps the seller that stood there on its day.
    expect(await run((s) => queueTax(s, bare.id, fakeTaxSystem))).toHaveLength(3);
    const { id } = await issued();
    expect(await run((s) => queueTax(s, id, fakeTaxSystem))).toEqual([]);
    await expect(run((s) => queueTax(s, id, fakeTaxSystem))).rejects.toThrow('tax.queued');
    const { tax } = await read(id);
    const later = { ...fakeTaxSystem, submit: async () => ({ status: 'later' as const }) };
    await expect(sendTax(system, tax!.id, later)).rejects.toThrow('tax.later');
    let count = 0;
    const counted = {
      ...fakeTaxSystem,
      submit: (document: Parameters<typeof fakeTaxSystem.submit>[0]) => {
        count += 1;
        return fakeTaxSystem.submit(document);
      },
    };
    await sendTax(system, tax!.id, counted);
    await sendTax(system, tax!.id, counted);
    expect(count).toBe(1);
    expect((await read(id)).tax).toMatchObject({ status: 'accepted' });
  });
});

describe('who may do what', () => {
  it('lets the accountant work with money, and a seller only see the own papers', async () => {
    const office = await newOffice(db, owner);
    const { as, member, issued, at, read, branchId } = office;
    const { id } = await issued();
    const accountant = await member({ role: 'accountant' });
    const which = await at(id);
    await as(accountant, (s) =>
      recordInvoicePayment(s, { ...which, nonce: nonce(), amount: 10n, method: 'cash' }),
    );
    expect((await read(id, accountant)).may).toEqual({
      edit: true,
      pay: true,
      refund: expect.any(Boolean),
      link: true,
      seesMoney: true,
    });
    const seller = await member({ role: 'seller', branches: [branchId] });
    await expect(read(id, seller)).rejects.toThrow(/not_found|access.denied/);
    const keeper = await member({ role: 'storekeeper', branches: [branchId] });
    await expect(as(keeper, (s) => invoices(s))).rejects.toThrow('access.denied');
    const now = await at(id);
    await expect(as(keeper, (s) => makeLink(s, now))).rejects.toThrow('access.denied');
  });

  it('closes with the module', async () => {
    const { run, issued } = await newOffice(db, owner);
    await issued();
    await run((s) => switchModule(s, { module: 'invoices', isOn: false }));
    await expect(run((s) => invoices(s))).rejects.toThrow('module.off');
  });
});

it('takes back goods of an order without asking twice for the same money', async () => {
  const office = await newOffice(db, owner);
  const { goods, contactId, run, read, at } = office;
  const { variantId } = await goods(5);
  const { id: orderId } = await run((s) =>
    createOrder(s, { contactId, lines: [{ variantId, quantity: 2 }], place: true }),
  );
  const order = () => run((s) => orderById(s, orderId));
  await run(async (s) =>
    confirmOrder(s, { id: orderId, version: (await orderById(s, orderId)).version }),
  );
  const made = await run((s) => invoiceOfOrder(s, orderId));
  await run((s) => issueInvoice(s, made));
  const { lines } = await read(made.id);
  const which = await at(made.id);
  await run((s) =>
    creditInvoice(s, {
      ...which,
      nonce: nonce(),
      reason: 'x',
      lines: [{ lineId: lines[0]!.id, quantity: 1 }],
    }),
  );
  await expect(pay(office, made.id, 20_000_000n)).rejects.toThrow('shop.paid_too_much');
  await pay(office, made.id, 10_000_000n);
  const { version } = await order();
  await run((s) => cancelOrder(s, { id: orderId, version, reason: 'x' }));
  expect(await read(made.id)).toMatchObject({ paid: 10_000_000n, order: { status: 'cancelled' } });
});

it('is not issued for an order that was cancelled', async () => {
  const { goods, contactId, run, read } = await newOffice(db, owner);
  const { variantId } = await goods(5);
  const { id: orderId } = await run((s) =>
    createOrder(s, { contactId, lines: [{ variantId, quantity: 1 }], place: true }),
  );
  const at = (s: Parameters<typeof orderById>[0]) =>
    orderById(s, orderId).then(({ version }) => ({ id: orderId, version }));
  await run(async (s) => confirmOrder(s, await at(s)));
  const made = await run((s) => invoiceOfOrder(s, orderId));
  await run(async (s) => cancelOrder(s, { ...(await at(s)), reason: 'x' }));
  await expect(run((s) => issueInvoice(s, made))).rejects.toThrow('invoice.order_cancelled');
  expect((await read(made.id)).number).toBeNull();
});

it('goes to a colleague with all other papers when somebody leaves', async () => {
  const office = await newOffice(db, owner);
  const { as, boss, member, customer, draft, issued, read, run, alerts } = office;
  const seller = await member({ role: 'accountant' });
  const contactId = (await customer(boss)).id;
  await office.system(({ tx }) =>
    tx.contact.update({ where: { id: contactId }, data: { ownerId: seller } }),
  );
  const { id } = await issued({ contactId });
  const quote = await run((s) =>
    createQuote(s, { ...without(draft({ contactId }), 'dueOn'), title: 'x' }),
  );
  await run((s) => createContract(s, { contactId, title: 'x', body: 'متن' }));
  const { today } = await read(id);
  const chequeId = await run((s) =>
    addCheque(s, {
      direction: 'received',
      number: '77',
      bank: 'ملی',
      holder: 'x',
      amount: 1_000_000n,
      dueOn: today,
      invoiceId: id,
    }),
  );
  expect((await read(id)).ownerId).toBe(seller);
  // Nobody has taken the work yet, so the owners of the business hear of a problem.
  await inBusiness(owner, office.businessId, () =>
    owner.query(`update "Membership" set "status" = 'inactive' where "userId" = $1`, [seller]),
  );
  await run((s) => moveCheque(s, { id: chequeId, version: 1, to: 'deposited' }));
  await run((s) => moveCheque(s, { id: chequeId, version: 2, to: 'bounced', reason: 'x' }));
  expect(await alerts()).toContain('invoice_problem');
  const given = await as(boss, (s) => giveRecords(s, { from: seller, to: boss }));
  expect(given).toMatchObject({ contacts: 1, quotes: 1, invoices: 1, cheques: 1, contracts: 1 });
  expect((await read(id)).ownerId).toBe(boss);
  expect((await run((s) => quoteById(s, quote.id))).ownerId).toBe(boss);
});

it('has only the number that the series gave, also behind the back of the program', async () => {
  const { system, run, draft, businessId, branchId, boss, issued } = await newOffice(db, owner);
  const { year, number } = await issued();
  const { id } = await run((s) => createInvoice(s, draft()));
  const stamp = { status: 'issued', year, issuedAt: new Date(), issuedOn: new Date(), seller: {} };
  for (const wrong of [number + 1, number + 5])
    await expect(
      system(({ tx }) => tx.invoice.update({ where: { id }, data: { ...stamp, number: wrong } })),
    ).rejects.toThrow(/not the next one|denied/);
  await expect(
    system(({ tx }) =>
      tx.invoice.create({
        data: {
          ...stamp,
          number: number + 1,
          businessId,
          branchId,
          ownerId: boss,
          kind: 'invoice',
          currency: 'IRR',
          buyer: {},
          subtotal: 1n,
          discountTotal: 0n,
          taxTotal: 0n,
          shipping: 0n,
          total: 1n,
        },
      }),
    ),
  ).rejects.toThrow(/begins as a draft|denied/);
});

it('keeps the text of a contract small, also when a place stands in it very often', async () => {
  const { run, contactId } = await newOffice(db, owner);
  const make = (count: number) =>
    run((s) =>
      createContract(s, {
        contactId,
        title: 'x',
        body: '{{a}} '.repeat(count),
        values: { a: 'ب'.repeat(2_000) },
      }),
    );
  await expect(make(9_000)).rejects.toThrow('contract.too_long');
  await make(20);
});
