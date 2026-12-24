'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { change } from '@/app/admin/run';
import type { FormResult } from '@/components/ui/form';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import {
  startMass,
  stopMass,
  type MassChange,
  type MassFilter,
} from '@/lib/platform/business/mass';
import { readCount, reading, wrongField } from '../businesses/parts/fields';
import { PROBLEMS } from '../businesses/parts/problems';

const LIST = '/admin/mass';
const text = z.string().max(2000);
const form = z.strictObject({
  planId: text.optional(),
  price: z.enum(['month', 'year', 'none']).optional(),
  source: z.enum(['plan', 'own', 'none']).optional(),
  value: text.optional(),
  reason: text,
  typed: text,
});

async function changeOf(
  kind: MassChange['kind'],
  { planId = '', price = 'none', source, value: typed = '' }: z.output<typeof form>,
): Promise<MassChange> {
  if (kind === 'business.suspend') return { kind };
  if (kind === 'business.plan') return { kind, planId, price };
  const count = readCount(typed);
  if (source === 'own' && (count === undefined || Number.isNaN(count))) {
    throw wrongField('value', (await getT())('platformBusiness.problems.limit_value'));
  }
  if (source === 'plan') return { kind, name: 'users' };
  return { kind, name: 'users', value: source === 'own' ? count! : null };
}

export async function start(
  filter: MassFilter,
  kind: MassChange['kind'],
  back: string,
  data: FormData,
): Promise<FormResult> {
  let id = '';
  const answer = await reading(async () => {
    const input = readForm(form, data);
    const wanted = await changeOf(kind, input);
    const { reason, typed } = input;
    return change(
      `${LIST}/new${back}` as `/admin${string}`,
      async (scope, proof) => {
        id = await startMass(scope, { filter, change: wanted, reason, typed }, proof);
      },
      PROBLEMS,
    );
  });
  if (answer.errors || answer.message) return answer;
  redirect(`${LIST}/${id}`);
}

export async function stop(mass: string): Promise<FormResult> {
  return change(`${LIST}/${z.uuid().parse(mass)}`, (scope) => stopMass(scope, mass), PROBLEMS);
}
