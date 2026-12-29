'use server';

import { z } from 'zod';
import { change } from '@/app/admin/run';
import type { FormResult } from '@/components/ui/form';
import { readForm } from '@/lib/http/read-form';
import { saveContact, switchMaintenance } from '@/lib/platform/product/settings';
import { toLatinDigits } from '@/lib/text/digits';
import { PROBLEMS } from '../businesses/parts/problems';

const form = z.strictObject({ phone: z.string().max(200), email: z.string().max(500) });

export async function save(data: FormData): Promise<FormResult> {
  const typed = readForm(form, data);
  return change('/admin/settings', (scope, proof) => saveContact(scope, typed, proof), PROBLEMS);
}

import { configureSms } from '@/lib/sms/settings';
const sms = z.strictObject({
  provider: z.string(),
  line: z.string(),
  template: z.string(),
  priority: z.string(),
  price: z.string(),
  credit: z.string(),
  limit: z.string(),
  type: z.string(),
  mode: z.string(),
  key: z.string(),
  revision: z.string(),
});
export async function saveSms(data: FormData): Promise<FormResult> {
  const typed = readForm(sms, data);
  return change('/admin/settings', (scope, proof) => configureSms(scope, typed, proof), {
    'sms.invalid': { text: (t) => t('platformBusiness.sms.invalid') },
    'sms.stale': { text: (t) => t('platformBusiness.sms.stale') },
  });
}

import { publish } from '@/lib/agents/publish';
const revert = z.strictObject({ target: z.string(), revision: z.string(), op: z.string() });
const fields = revert.extend({
  model: z.string(),
  version: z.string(),
  provider: z.string(),
  source: z.string(),
  region: z.string(),
  price: z.string(),
  budget: z.string(),
  percent: z.string(),
  ceiling: z.string(),
  state: z.string(),
  key: z.string(),
});
export async function saveRelease(data: FormData): Promise<FormResult> {
  const typed = readForm(
    data instanceof FormData && data.get('op') === 'rollback' ? revert : fields,
    data,
  );
  return change('/admin/settings', (s, proof) => publish(s, typed, proof), {
    'crm.conflict': { text: (t) => t('agents.fail') },
  });
}

const pause = z.strictObject({ minutes: z.string().max(10).default('') });
export async function setMaintenance(isOn: boolean, data: FormData): Promise<FormResult> {
  const minutes = Number(toLatinDigits(readForm(pause, data).minutes.trim() || '0'));
  return change(
    '/admin/settings',
    (scope, proof) => switchMaintenance(scope, { isOn: isOn === true, minutes }, proof),
    {
      'setting.minutes': {
        text: (t) => t('platformBusiness.settings.maintenance.wrong'),
        field: 'minutes',
      },
    },
  );
}
