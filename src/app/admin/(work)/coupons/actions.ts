'use server';

import { z } from 'zod';
import { change, type Problems } from '@/app/admin/run';
import type { FormResult } from '@/components/ui/form';
import { readForm } from '@/lib/http/read-form';
import { createCoupon, retireCoupon } from '@/lib/platform/product/coupons';
import { endOf, readCount, readDayField, reading } from '../businesses/parts/fields';
import { ADMIN_ZONE } from '../businesses/parts/shared';

const HERE = '/admin/coupons';
const FIELDS = {
  code: 'code',
  taken: 'code',
  percent: 'percent',
  uses: 'maxUses',
  end: 'endDay',
  plans: 'planIds',
  retired: undefined,
} as const;
const PROBLEMS: Problems = Object.fromEntries(
  Object.entries(FIELDS).map(([name, field]) => [
    `coupon.${name}`,
    { text: (t) => t(`platformMoney.coupons.problems.${name as keyof typeof FIELDS}`), field },
  ]),
);

const text = z.string().max(2000);
const form = z.strictObject({
  code: text,
  percent: text,
  maxUses: text,
  endDay: text,
  planIds: text,
});
export async function addCoupon(data: FormData): Promise<FormResult> {
  const { code, percent, maxUses, endDay, planIds } = readForm(form, data);
  return reading(async () => {
    const day = await readDayField('endDay', endDay);
    return change(
      HERE,
      (scope, proof) =>
        createCoupon(
          scope,
          {
            code,
            percent: readCount(percent) ?? NaN,
            maxUses: readCount(maxUses) ?? NaN,
            endsAt: day && endOf(day, ADMIN_ZONE),
            planIds: planIds.split(',').filter(Boolean),
          },
          proof,
        ),
      PROBLEMS,
    );
  });
}

export async function retire(id: string): Promise<FormResult> {
  return change(HERE, (scope, proof) => retireCoupon(scope, String(id), proof), PROBLEMS);
}
