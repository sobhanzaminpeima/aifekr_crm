'use server';

import type { FormResult } from '@/components/ui/form';
import { todayOf } from '@/lib/invoices/common';
import {
  addDeposit,
  closeUnclear,
  ignoreDeposit,
  matchDeposit,
  unclear,
} from '@/lib/invoices/deposits';
import { moneySetting } from '@/lib/invoices/setting';
import { AppError } from '@/lib/errors';
import { onlineProvider } from '@/lib/payment';
import { runFor } from '@/lib/shop/pay-page';
import { checkPayment } from '@/lib/shop/payments';
import { FieldProblem, reader, shopWork } from '../../products/work';
import { dayFrom } from '../read';

const PAGE = '/app/invoices/deposits?done=';

export async function saveDeposit(business: string, data: FormData): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (scope) => {
    const { currency } = await moneySetting(scope);
    const { calendar } = await todayOf(scope);
    const amount = read.money('amount', currency);
    if (amount <= 0n) throw new FieldProblem('amount', 'shop.problems.amount');
    const paidOn = dayFrom(read, 'paidOn', calendar);
    if (!paidOn) throw new FieldProblem('paidOn', 'validation.required');
    await addDeposit(scope, {
      nonce: read.text('nonce'),
      amount,
      paidOn,
      text: read.text('text'),
      trace: read.text('trace'),
    });
    return PAGE + 'saved';
  });
}

export async function moveDeposit(
  business: string,
  to: 'match' | 'ignore' | 'undo',
  data: FormData,
): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (scope) => {
    if (to === 'match')
      await matchDeposit(scope, { ...read.revision(), invoiceId: read.text('invoiceId') });
    else await ignoreDeposit(scope, read.revision(), to === 'undo');
    return PAGE + 'saved';
  });
}

/** Asks the bank about one visit that nobody could clear up. No transaction is open meanwhile. */
export async function askAgain(business: string, id: string): Promise<FormResult> {
  let paymentId: string | undefined;
  const refused = await shopWork(business, async (scope) => {
    paymentId = (await unclear(scope)).find((one) => one.id === id)?.paymentId;
    if (!paymentId) throw new AppError('not_found');
    return {};
  });
  if (!paymentId || refused.message) return refused;
  const run = runFor(business);
  const provider = onlineProvider(run);
  if (provider) await checkPayment(run, provider, paymentId);
  return shopWork(business, async () => PAGE + 'asked');
}

/** After a person has looked at the panel of the gateway and found no money. */
export async function closeVisit(business: string, id: string): Promise<FormResult> {
  return shopWork(business, async (scope) => {
    await closeUnclear(scope, id);
    return PAGE + 'closed';
  });
}
