'use server';

import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { z } from 'zod';
import { change, read } from '@/app/admin/run';
import { TextLink } from '@/components/ui/button';
import type { FormResult } from '@/components/ui/form';
import { AppError } from '@/lib/errors';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { parsePhone } from '@/lib/phone';
import {
  addNote,
  chooseFlag,
  createForCustomer,
  removeNote,
  setModule,
} from '@/lib/platform/business/change';
import { listBusinesses } from '@/lib/platform/business/look';
import {
  changePlan,
  PRICE_CHOICES,
  setLimit,
  SUBSCRIPTION_STATUSES,
} from '@/lib/platform/business/plan';
import {
  askToClose,
  closeBusiness,
  reopenBusiness,
  suspendBusiness,
} from '@/lib/platform/business/status';
import { requirePlatform } from '@/lib/platform/server';
import { ADMIN_ZONE } from './parts/shared';
import { endOf, readCount, readDayField, reading, wrongField } from './parts/fields';
import { PROBLEMS } from './parts/problems';

const LIST = '/admin/businesses';
const text = z.string().max(5000);
const id = z.uuid();
const placeOf = (business: string) => `${LIST}/${id.parse(business)}` as const;

const searchForm = z.strictObject({
  q: text,
  status: text,
  plan: text,
  region: text,
  subscription: text,
});
export async function search(data: FormData): Promise<FormResult & { found?: ReactNode }> {
  const staff = await requirePlatform('business.view');
  const { q, ...chosen } = readForm(searchForm, data);
  if (!parsePhone(q).ok) {
    const filter = Object.entries({ q: q.trim().slice(0, 100), ...chosen });
    const query = new URLSearchParams(filter.filter(([, value]) => value));
    redirect(query.size > 0 ? `${LIST}?${query}` : LIST);
  }
  const t = await getT();
  const { found } = await read(staff, (scope) =>
    listBusinesses(scope, { search: q, planId: chosen.plan, ...chosen }),
  );
  const rows = found?.rows ?? [];
  if (rows.length === 0) return { errors: { q: t('platformBusiness.list.noNumber') } };
  if (rows.length === 1) redirect(placeOf(rows[0]!.id));
  return {
    found: (
      <ul aria-label={t('platformBusiness.list.found')} className="grid gap-1">
        {rows.map((row) => (
          <li key={row.id}>
            <TextLink href={placeOf(row.id)}>{row.name}</TextLink>
          </li>
        ))}
      </ul>
    ),
  };
}

const newForm = z.strictObject({
  id,
  phone: text,
  owner: text,
  name: text,
  region: text,
  industry: text,
  branch: text,
});
export async function create(data: FormData): Promise<FormResult> {
  const input = readForm(newForm, data);
  const answer = await change(
    `${LIST}/new`,
    async (scope) => {
      const region = z.enum(['iran', 'international']).safeParse(input.region);
      if (!region.success) throw new AppError('business.region');
      await createForCustomer(scope, { ...input, region: region.data });
    },
    PROBLEMS,
  );
  if (answer.errors || answer.message) return answer;
  redirect(placeOf(input.id));
}

const reasonForm = z.strictObject({ reason: text });
export async function suspend(business: string, data: FormData): Promise<FormResult> {
  const { reason } = readForm(reasonForm, data);
  return change(
    placeOf(business),
    (scope, proof) => suspendBusiness(scope, { id: business, reason }, proof),
    PROBLEMS,
  );
}
export async function reopen(business: string, data: FormData): Promise<FormResult> {
  const { reason } = readForm(reasonForm, data);
  return change(
    placeOf(business),
    (scope, proof) => reopenBusiness(scope, { id: business, reason }, proof),
    PROBLEMS,
  );
}
export async function askClosing(business: string, data: FormData): Promise<FormResult> {
  const { reason } = readForm(reasonForm, data);
  return change(
    placeOf(business),
    (scope, proof) => askToClose(scope, { id: business, reason }, proof),
    PROBLEMS,
  );
}

const closeForm = z.strictObject({ reason: text, typed: text });
export async function close(business: string, data: FormData): Promise<FormResult> {
  const input = readForm(closeForm, data);
  return change(
    placeOf(business),
    (scope, proof) => closeBusiness(scope, { id: business, ...input }, proof),
    PROBLEMS,
  );
}

const planForm = z.strictObject({
  planId: text,
  price: z.enum(PRICE_CHOICES),
  status: z.enum(SUBSCRIPTION_STATUSES),
  endDay: text,
  reason: text,
});
export async function savePlan(business: string, data: FormData): Promise<FormResult> {
  return reading(async () => {
    const { endDay, ...input } = readForm(planForm, data);
    const day = await readDayField('endDay', endDay);
    const endsAt = day && endOf(day, ADMIN_ZONE);
    return change(
      placeOf(business),
      (scope, proof) => changePlan(scope, { id: business, ...input, endsAt }, proof),
      PROBLEMS,
    );
  });
}

const limitForm = z.strictObject({
  source: z.enum(['plan', 'own', 'none']),
  value: text,
  reason: text,
});
export async function saveLimit(
  business: string,
  name: string,
  data: FormData,
): Promise<FormResult> {
  return reading(async () => {
    const { source, value: typed, reason } = readForm(limitForm, data);
    const count = readCount(typed);
    if (source === 'own' && (count === undefined || Number.isNaN(count))) {
      throw wrongField('value', (await getT())('platformBusiness.problems.limit_value'));
    }
    const value = source === 'plan' ? undefined : source === 'none' ? null : count;
    return change(
      placeOf(business),
      (scope, proof) => setLimit(scope, { id: business, name, value, reason }, proof),
      PROBLEMS,
    );
  });
}

export async function flipModule(
  business: string,
  module: string,
  isOn: boolean,
): Promise<FormResult> {
  return change(
    placeOf(business),
    (scope) => setModule(scope, { id: business, module, isOn: isOn === true }),
    PROBLEMS,
  );
}

const flagForm = z.strictObject({ choice: z.enum(['share', 'on', 'off']), reason: text });
export async function saveChoice(
  business: string,
  flag: string,
  data: FormData,
): Promise<FormResult> {
  const { choice, reason } = readForm(flagForm, data);
  const isOn = choice === 'share' ? null : choice === 'on';
  return change(
    placeOf(business),
    (scope, proof) => chooseFlag(scope, { id: business, flag, isOn, reason }, proof),
    PROBLEMS,
  );
}

const noteForm = z.strictObject({ text });
export async function saveNote(business: string, data: FormData): Promise<FormResult> {
  const note = readForm(noteForm, data);
  return change(
    placeOf(business),
    (scope) => addNote(scope, { id: business, text: note.text }),
    PROBLEMS,
  );
}
export async function dropNote(business: string, noteId: string): Promise<FormResult> {
  return change(
    placeOf(business),
    (scope) => removeNote(scope, { id: business, noteId }),
    PROBLEMS,
  );
}
