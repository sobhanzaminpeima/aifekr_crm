'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { change } from '@/app/admin/run';
import type { FormResult } from '@/components/ui/form';
import { readForm } from '@/lib/http/read-form';
import { parseMoney } from '@/lib/money';
import {
  askMove,
  correctAccount,
  createReseller,
  decideResellerPayment,
  LEVELS,
  offerTerms,
  setResellerStatus,
  withdrawMove,
} from '@/lib/platform/resellers';
import { toLatinDigits } from '@/lib/text/digits';
import { startOfDay } from '@/lib/time';
import { readCount, readDayField, reading } from '../businesses/parts/fields';
import { ADMIN_ZONE } from '../businesses/parts/shared';
import { PROBLEMS } from './problems';

const LIST = '/admin/resellers';
const text = z.string().max(5000);
const id = z.uuid();
const pageOf = (one: string) => `${LIST}/${id.parse(one)}` as const;
const reasonForm = z.strictObject({ reason: text });

const newForm = z.strictObject({
  id,
  name: text,
  region: z.enum(['iran', 'international']),
  person: text,
  phone: text,
  note: text,
});
export async function create(data: FormData): Promise<FormResult> {
  const input = readForm(newForm, data);
  const answer = await change(
    `${LIST}/new`,
    (scope, proof) => createReseller(scope, input, proof),
    PROBLEMS,
  );
  if (!answer.errors && !answer.message) redirect(pageOf(input.id));
  return answer;
}

const status = z.enum(['active', 'refused', 'stopped', 'ended']);
export async function setStatus(one: string, to: string, data: FormData): Promise<FormResult> {
  const { reason } = readForm(reasonForm, data);
  return change(
    pageOf(one),
    (scope, proof) =>
      setResellerStatus(scope, { id: one, status: status.parse(to), reason }, proof),
    PROBLEMS,
  );
}

const COUNTS = [
  'percent',
  'maxPercent',
  'lowPercent',
  'minBusinesses',
  'dueDays',
  'blockDays',
  'graceDays',
  'trialDays',
] as const;
const termsForm = z.strictObject({
  level: z.enum(LEVELS),
  percent: text,
  maxPercent: text,
  lowPercent: text,
  minBusinesses: text,
  dueDays: text,
  blockDays: text,
  graceDays: text,
  trialDays: text,
  steps: text,
  minFrom: text,
  creditLimit: text,
  currency: z.enum(['IRR', 'USD']),
  note: text,
});
/** «۱۰، ۳۳» in each line. Something else becomes NaN, and the service refuses it. */
const readSteps = (typed: string) =>
  toLatinDigits(typed)
    .split('\n')
    .map((line) => line.match(/\d+|[^\d\s،,:%٪-]+/g) ?? [])
    .filter((parts) => parts.length > 0)
    .map(([from, percent, ...rest]) => ({
      from: Number(from),
      percent: rest.length > 0 ? NaN : Number(percent),
    }));
export async function offer(one: string, data: FormData): Promise<FormResult> {
  const form = readForm(termsForm, data);
  return reading(async () => {
    const day = await readDayField('minFrom', form.minFrom);
    const limit = parseMoney(form.creditLimit, form.currency);
    const counts = Object.fromEntries(
      COUNTS.map((name) => [name, readCount(form[name]) ?? NaN]),
    ) as Record<(typeof COUNTS)[number], number>;
    return change(
      pageOf(one),
      (scope, proof) =>
        offerTerms(
          scope,
          one,
          {
            ...counts,
            level: form.level,
            steps: readSteps(form.steps),
            minFrom: day ? startOfDay(day, ADMIN_ZONE) : new Date(),
            creditLimit: limit.ok ? limit.money.amount : -1n,
            note: form.note,
          },
          proof,
        ),
      PROBLEMS,
    );
  });
}

export async function decidePayment(
  one: string,
  payment: string,
  yes: boolean,
  data: FormData,
): Promise<FormResult> {
  const reason = yes === true ? '' : readForm(reasonForm, data).reason;
  return change(
    pageOf(one),
    (scope, proof) =>
      decideResellerPayment(scope, { id: payment, yes: yes === true, reason }, proof),
    PROBLEMS,
  );
}

const correctForm = z.strictObject({
  direction: z.enum(['less', 'more']),
  amount: text,
  currency: z.enum(['IRR', 'USD']),
  reason: text,
});
export async function correct(one: string, key: string, data: FormData): Promise<FormResult> {
  const { direction, amount, currency, reason } = readForm(correctForm, data);
  const read = parseMoney(amount, currency);
  const sum = read.ok ? read.money.amount : 0n;
  return change(
    pageOf(one),
    (scope, proof) =>
      correctAccount(
        scope,
        { id: one, amount: direction === 'less' ? sum : -sum, reason, key },
        proof,
      ),
    PROBLEMS,
  );
}

/** From the page of a business. An empty choice means: to us. */
export async function move(business: string, data: FormData): Promise<FormResult> {
  const { toId, reason } = readForm(z.strictObject({ toId: text, reason: text }), data);
  const businessId = id.parse(business);
  return change(
    `/admin/businesses/${businessId}`,
    (scope, proof) =>
      askMove(scope, { businessId, toId: toId === 'us' ? null : toId, reason }, proof),
    PROBLEMS,
  );
}
export async function takeBack(business: string): Promise<FormResult> {
  const businessId = id.parse(business);
  return change(
    `/admin/businesses/${businessId}`,
    (scope, proof) => withdrawMove(scope, businessId, proof),
    PROBLEMS,
  );
}
