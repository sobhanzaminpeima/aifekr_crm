'use server';

import type { FormResult } from '@/components/ui/form';
import { addCheque, CHEQUE_STATUSES, moveCheque } from '@/lib/invoices/cheques';
import { todayOf } from '@/lib/invoices/common';
import { moneySetting } from '@/lib/invoices/setting';
import { toLatinDigits } from '@/lib/text/digits';
import { dayFrom } from '../invoices/read';
import { FieldProblem, reader, shopWork } from '../products/work';

const plain = (text: string) => toLatinDigits(text).replace(/[\s-]/g, '');

export async function saveCheque(business: string, data: FormData): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (scope) => {
    const { currency } = await moneySetting(scope);
    const { calendar } = await todayOf(scope);
    for (const name of ['number', 'bank', 'holder'])
      if (!read.text(name)) throw new FieldProblem(name, 'validation.required');
    if (!/^[\dA-Za-z/]{1,20}$/.test(plain(read.text('number'))))
      throw new FieldProblem('number', 'shop.problems.number');
    if (!/^(\d{16})?$/.test(plain(read.text('sayad'))))
      throw new FieldProblem('sayad', 'shop.problems.number');
    const amount = read.money('amount', currency);
    if (amount <= 0n) throw new FieldProblem('amount', 'shop.problems.amount');
    const dueOn = dayFrom(read, 'dueOn', calendar);
    if (!dueOn) throw new FieldProblem('dueOn', 'validation.required');
    const invoiceId = read.text('invoiceId') || null;
    await addCheque(scope, {
      direction: invoiceId || read.text('direction') !== 'issued' ? 'received' : 'issued',
      number: read.text('number'),
      sayad: read.text('sayad'),
      bank: read.text('bank'),
      holder: read.text('holder'),
      amount,
      dueOn,
      note: read.text('note'),
      invoiceId,
    });
    return invoiceId ? `/app/invoices/${invoiceId}?done=saved` : '/app/cheques?done=saved';
  });
}

export async function changeCheque(business: string, data: FormData): Promise<FormResult> {
  const read = reader(data);
  return shopWork(business, async (scope) => {
    const { calendar } = await todayOf(scope);
    const to = CHEQUE_STATUSES.find((one) => one === read.text('to'));
    if (!to) throw new FieldProblem('to', 'validation.required');
    if (to === 'bounced' && !read.text('reason'))
      throw new FieldProblem('reason', 'invoice.problems.cheque_reason');
    await moveCheque(scope, {
      ...read.revision(),
      to,
      on: (to === 'cleared' && dayFrom(read, 'on', calendar)) || undefined,
      reason: read.text('reason'),
    });
    return '/app/cheques?done=saved';
  });
}
