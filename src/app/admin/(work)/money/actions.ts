'use server';

import { z } from 'zod';
import { change, type Problems } from '@/app/admin/run';
import type { FormResult } from '@/components/ui/form';
import { readForm } from '@/lib/http/read-form';
import { isCurrency, parseMoney } from '@/lib/money';
import {
  addItem,
  askLargeRefund,
  confirmPayment,
  decideDispute,
  markReturned,
  refusePayment,
  retireItem,
  saveRules,
} from '@/lib/platform/money';
import { readCount } from '../businesses/parts/fields';
import { PROBLEMS as SHARED } from '../businesses/parts/problems';

const HERE = '/admin/money';
const SALE = '/admin/money/sale';
const text = z.string().max(5000);
const PROBLEMS: Problems = {
  'business.reason': SHARED['business.reason']!,
  'money.over': { text: (t) => t('platformMoney.problems.over') },
  'money.receipt': { text: (t) => t('platformMoney.problems.receipt') },
  'money.rules': { text: (t) => t('platformMoney.problems.rules') },
  'money.item': { text: (t) => t('platformMoney.problems.item') },
};

export async function confirm(id: string, data: FormData): Promise<FormResult> {
  const { receipt } = readForm(z.strictObject({ receipt: text }), data);
  return change(HERE, (scope, proof) => confirmPayment(scope, { id, receipt }, proof), PROBLEMS);
}

const reasonForm = z.strictObject({ reason: text });
export async function refuse(id: string, data: FormData): Promise<FormResult> {
  const { reason } = readForm(reasonForm, data);
  return change(HERE, (scope, proof) => refusePayment(scope, { id, reason }, proof), PROBLEMS);
}
export async function askRefund(id: string, data: FormData): Promise<FormResult> {
  const { reason } = readForm(reasonForm, data);
  return change(HERE, (scope, proof) => askLargeRefund(scope, { id, reason }, proof), PROBLEMS);
}
export async function returned(id: string, data: FormData): Promise<FormResult> {
  const { trace } = readForm(z.strictObject({ trace: text }), data);
  return change(HERE, (scope, proof) => markReturned(scope, { id, trace }, proof), PROBLEMS);
}
export async function decide(id: string, yes: boolean, data: FormData): Promise<FormResult> {
  const { reason } = readForm(reasonForm, data);
  return change(
    '/admin/disputes',
    (scope, proof) => decideDispute(scope, { id, yes: yes === true, reason }, proof),
    PROBLEMS,
  );
}

const rulesForm = z.strictObject({
  graceDays: text,
  trialDays: text,
  refundDays: text,
  noticeDays: text,
});
export async function rules(data: FormData): Promise<FormResult> {
  const typed = readForm(rulesForm, data);
  const days = (name: keyof typeof typed) => readCount(typed[name]) ?? NaN;
  return change(
    SALE,
    (scope, proof) =>
      saveRules(
        scope,
        {
          graceDays: days('graceDays'),
          trialDays: days('trialDays'),
          refundDays: days('refundDays'),
          noticeDays: days('noticeDays'),
        },
        proof,
      ),
    PROBLEMS,
  );
}

const itemForm = z.strictObject({
  kind: z.enum(['credit', 'setup']),
  nameFa: text,
  nameEn: text,
  units: text,
  currency: z.string().refine(isCurrency),
  amount: text,
});
export async function add(data: FormData): Promise<FormResult> {
  const { units, amount, ...input } = readForm(itemForm, data);
  const read = parseMoney(amount, input.currency);
  return change(
    SALE,
    (scope, proof) =>
      addItem(
        scope,
        { ...input, units: readCount(units) ?? NaN, amount: read.ok ? read.money.amount : 0n },
        proof,
      ),
    PROBLEMS,
  );
}
export async function retire(id: string): Promise<FormResult> {
  return change(SALE, (scope, proof) => retireItem(scope, id, proof), PROBLEMS);
}
