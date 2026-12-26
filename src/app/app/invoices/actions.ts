'use server';

import { payAddress } from '@/lib/invoices/assistant';
import { todayOf } from '@/lib/invoices/common';
import { goodsToBill, type BillGoods } from '@/lib/invoices/goods';
import {
  createInvoice,
  creditInvoice,
  dropInvoice,
  editInvoice,
  invoiceById,
  invoiceOfOrder,
  issueInvoice,
} from '@/lib/invoices/invoices';
import {
  dropPlan,
  makeLink,
  planInvoice,
  recordInvoicePayment,
  recordInvoiceRefund,
  splitPlan,
} from '@/lib/invoices/money';
import { moneySetting } from '@/lib/invoices/setting';
import { queueTax } from '@/lib/invoices/tax';
import { formatMoney } from '@/lib/money';
import { currencyOf } from '@/lib/shop/common';
import { makeOrderLink } from '@/lib/shop/payments';
import { stepOf } from '@/lib/shop/pricing';
import type { FormResult } from '@/components/ui/form';
import { FieldProblem, reader, shopWork, type Reader } from '../products/work';
import { costsFrom, dayFrom, linesFrom, partyFrom } from './read';

const page = (id: string, done = 'saved') => `/app/invoices/${id}?done=${done}`;

export async function findBillGoods(business: string, q: string): Promise<BillGoods[]> {
  let found: BillGoods[] = [];
  await shopWork(business, async (scope) => {
    found = await goodsToBill(scope, String(q));
    return {};
  });
  return found;
}

export async function saveInvoice(business: string, data: FormData): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (scope) => {
    const { currency } = await moneySetting(scope);
    const { calendar } = await todayOf(scope);
    const papers = {
      buyer: partyFrom(read),
      dueOn: dayFrom(read, 'dueOn', calendar),
      note: read.text('note'),
    };
    const id = read.text('id');
    if (!id) {
      const row = await createInvoice(scope, {
        ...papers,
        ...costsFrom(read, currency),
        contactId: read.text('contactId'),
        lines: linesFrom(read, currency),
      });
      return page(row.id);
    }
    if (read.has('fromOrder')) {
      // The goods of an order are not in this form. The service keeps them as they are.
      const { lines } = await invoiceById(scope, id);
      await editInvoice(scope, {
        ...papers,
        ...read.revision(),
        lines: lines.map(({ title, quantity, unitPrice }) => ({ title, quantity, unitPrice })),
      });
    } else
      await editInvoice(scope, {
        ...papers,
        ...costsFrom(read, currency),
        ...read.revision(),
        lines: linesFrom(read, currency),
      });
    return page(id);
  });
}

export async function moveInvoice(
  business: string,
  to: 'issue' | 'drop' | 'dropPlan',
  data: FormData,
): Promise<FormResult> {
  const revision = reader(data).revision();
  return shopWork(business, async (scope) => {
    if (to === 'drop') {
      await dropInvoice(scope, revision);
      return '/app/invoices?done=dropped';
    }
    if (to === 'issue') {
      await issueInvoice(scope, revision);
      return page(revision.id, 'issued');
    }
    await dropPlan(scope, revision);
    return page(revision.id);
  });
}

export async function fromOrder(business: string, orderId: string): Promise<FormResult> {
  return shopWork(business, async (scope) => page((await invoiceOfOrder(scope, orderId)).id));
}

const amountFrom = async (read: Reader, name: string, scope: Parameters<typeof moneySetting>[0]) =>
  read.money(name, (await moneySetting(scope)).currency);
const HAND = ['cash', 'card', 'transfer'] as const;
export async function writeInvoiceMoney(
  business: string,
  kind: 'payment' | 'refund',
  data: FormData,
): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (scope) => {
    const method = HAND.find((one) => one === read.text('method'));
    if (!method) throw new FieldProblem('method', 'validation.required');
    const common = {
      ...read.revision(),
      nonce: read.text('nonce'),
      amount: await amountFrom(read, 'amount', scope),
      method,
    };
    if (common.amount <= 0n) throw new FieldProblem('amount', 'shop.problems.amount');
    if (kind === 'payment')
      await recordInvoicePayment(scope, { ...common, receipt: read.text('receipt') });
    else {
      if (!read.text('note')) throw new FieldProblem('note', 'validation.required');
      await recordInvoiceRefund(scope, { ...common, note: read.text('note') });
    }
    return page(common.id);
  });
}

export async function saveCredit(business: string, data: FormData): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (scope) => {
    const lines = [...data.keys()].flatMap((name) => {
      const lineId = /^back-(.+)$/.exec(name)?.[1];
      const quantity = lineId ? (read.mayBe(name, read.count) ?? 0) : 0;
      return lineId && quantity > 0 ? [{ lineId, quantity }] : [];
    });
    if (!read.text('reason')) throw new FieldProblem('reason', 'validation.required');
    const id = await creditInvoice(scope, {
      ...read.revision(),
      nonce: read.text('nonce'),
      reason: read.text('reason'),
      shipping: read.has('shipping'),
      lines,
    });
    return page(id, 'credited');
  });
}

export async function savePlan(business: string, data: FormData): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (scope) => {
    const count = read.count('count');
    if (count < 2 || count > 60) throw new FieldProblem('count', 'invoice.problems.plan_count');
    const { calendar } = await todayOf(scope);
    const first = dayFrom(read, 'first', calendar);
    if (!first) throw new FieldProblem('first', 'validation.required');
    const revision = read.revision();
    const { open, currency } = await invoiceById(scope, revision.id);
    const parts = splitPlan(open, count, first, calendar, stepOf(currency));
    if (parts.some(({ amount }) => amount <= 0n))
      throw new FieldProblem('count', 'invoice.problems.plan_count');
    await planInvoice(scope, { ...revision, parts });
    return page(revision.id);
  });
}

export type LinkAnswer = { message: string } | { url: string; amount: string };
/** The address is in this answer only: the database keeps a fingerprint of it. */
export async function createLink(business: string, data: FormData): Promise<LinkAnswer> {
  const read = reader(data);
  let made: LinkAnswer = { message: '' };
  const { message, errors } = await shopWork(business, async (scope, t) => {
    const { currency } = await moneySetting(scope);
    const amount = read.mayBe('amount', (name) => read.money(name, currency)) ?? undefined;
    if (amount === 0n) throw new FieldProblem('amount', 'shop.problems.amount');
    const link = await makeLink(scope, { ...read.revision(), amount });
    made = {
      url: payAddress(scope.businessId, link.token),
      amount: formatMoney({ amount: link.amount, currency }, t),
    };
  });
  const problem = message ?? Object.values(errors ?? {})[0];
  return problem ? { message: problem } : made;
}

/** The same for an order. It is always for all that is open. */
export async function createOrderLink(business: string, data: FormData): Promise<LinkAnswer> {
  let made: LinkAnswer = { message: '' };
  const { message } = await shopWork(business, async (scope, t) => {
    const link = await makeOrderLink(scope, reader(data).revision());
    const { amount, currency } = await scope.tx.payment.findFirstOrThrow({
      where: { id: link.id },
      select: { amount: true, currency: true },
    });
    made = {
      url: payAddress(scope.businessId, link.token),
      amount: formatMoney({ amount, currency: currencyOf(currency) }, t),
    };
  });
  return message ? { message } : made;
}

export async function sendToTax(business: string, id: string): Promise<FormResult> {
  return shopWork(business, async (scope, t) => {
    const missing = await queueTax(scope, id);
    if (missing.length > 0)
      return {
        message: [
          t('invoice.taxes.missing'),
          ...missing.map((name) => t(`invoice.taxes.problems.${name}`)),
        ].join(' · '),
      };
  });
}
