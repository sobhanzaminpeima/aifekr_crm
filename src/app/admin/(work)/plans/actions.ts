'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { change } from '@/app/admin/run';
import type { FormResult } from '@/components/ui/form';
import { AppError } from '@/lib/errors';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { isCurrency, parseMoney } from '@/lib/money';
import { LIMITS, type LimitName } from '@/lib/plans/limits';
import { addPrice, createPlan, retirePlan, savePlan } from '@/lib/platform/product/plans';
import { startOfDay, dayIn } from '@/lib/time';
import { readCount, readDayField, reading, wrongField } from '../businesses/parts/fields';
import { PROBLEMS } from '../businesses/parts/problems';
import { ADMIN_ZONE } from '../businesses/parts/shared';

const LIST = '/admin/plans';
const text = z.string().max(2000);
const placeOf = (plan: string) => `${LIST}/${z.uuid().parse(plan)}` as const;

const limits = Object.fromEntries(LIMITS.map((name) => [name, text])) as Record<
  LimitName,
  typeof text
>;
const content = { nameFa: text, nameEn: text, position: text, modules: text, ...limits };
const editForm = z.strictObject(content);
const newForm = z.strictObject({ ...content, code: text });

const contentOf = ({ nameFa, nameEn, position, modules, ...typed }: z.output<typeof editForm>) => ({
  nameFa,
  nameEn,
  position: readCount(position) ?? NaN,
  // An empty field: without a limit, as its hint says.
  limits: Object.fromEntries(LIMITS.map((name) => [name, readCount(typed[name]) ?? null])),
  modules: modules.split(',').filter(Boolean),
});

export async function create(data: FormData): Promise<FormResult> {
  const { code, ...input } = readForm(newForm, data);
  let id = '';
  const answer = await change(
    `${LIST}/new`,
    async (scope, proof) => {
      id = await createPlan(scope, { code, ...contentOf(input) }, proof);
    },
    USERS,
  );
  if (answer.errors || answer.message) return answer;
  redirect(placeOf(id));
}

export async function save(plan: string, data: FormData): Promise<FormResult> {
  const input = readForm(editForm, data);
  return change(
    placeOf(plan),
    (scope, proof) => savePlan(scope, { id: plan, ...contentOf(input) }, proof),
    USERS,
  );
}
/** Here the limit has the name of its field. */
const USERS = {
  ...PROBLEMS,
  'plan.limit_value': { ...PROBLEMS['plan.limit_value']!, field: 'users' },
};

export async function setRetired(plan: string, isRetired: boolean): Promise<FormResult> {
  return change(
    placeOf(plan),
    (scope, proof) => retirePlan(scope, { id: plan, isRetired: isRetired === true }, proof),
    PROBLEMS,
  );
}

const priceForm = z.strictObject({
  period: z.enum(['month', 'year']),
  currency: text,
  amount: text,
  fromDay: text,
});
/** The amount is typed in toman for Iran, and saved in rials. */
export async function savePrice(plan: string, data: FormData): Promise<FormResult> {
  return reading(async () => {
    const { period, currency, amount, fromDay } = readForm(priceForm, data);
    if (!isCurrency(currency)) throw new AppError('form.malformed');
    const read = parseMoney(amount, currency);
    if (!read.ok) {
      const t = await getT();
      throw wrongField(
        'amount',
        read.reason === 'empty'
          ? t('platformBusiness.problems.empty')
          : t(`ui.amount.problems.${read.reason}`),
      );
    }
    const day = await readDayField('fromDay', fromDay);
    // Today means from now on, because the day has begun already.
    const from = day && day !== dayIn(new Date(), ADMIN_ZONE) ? startOfDay(day, ADMIN_ZONE) : null;
    const region = currency === 'IRR' ? 'iran' : 'international';
    return change(
      placeOf(plan),
      (scope, proof) =>
        addPrice(scope, { planId: plan, region, period, price: read.money, from }, proof),
      PROBLEMS,
    );
  });
}
