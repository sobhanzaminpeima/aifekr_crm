'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { change, type Problems } from '@/app/admin/run';
import type { FormResult } from '@/components/ui/form';
import { readForm } from '@/lib/http/read-form';
import { askSupport, endSupport, takeSupport } from '@/lib/platform/support';

const HERE = '/admin/support';
const PROBLEMS: Problems = {
  'support.over': { text: (t) => t('support.problems.over') },
  'support.reason': { text: (t) => t('support.problems.reason'), field: 'reason' },
  'support.hours': { text: (t) => t('support.problems.hours'), field: 'hours' },
  'support.scope': { text: (t) => t('support.problems.scope'), field: 'scope' },
  'support.cannot_ask': { text: (t) => t('platformSupport.problems.cannot_ask') },
};

const askForm = z.strictObject({
  reason: z.string().max(5_000),
  hours: z.string().max(20).optional(),
  scope: z.string().max(20).optional(),
});

export async function ask(businessId: string, data: FormData): Promise<FormResult> {
  const { reason, hours, scope: wanted } = readForm(askForm, data);
  const result = await change(
    `${HERE}/new`,
    (scope) =>
      askSupport(scope, {
        businessId,
        reason,
        hours: Number(hours || NaN),
        scope: wanted ?? '',
      }),
    PROBLEMS,
  );
  if (result.message || result.errors) return result;
  redirect(HERE);
}

export async function take(id: string): Promise<FormResult> {
  return change(HERE, (scope) => takeSupport(scope, id), PROBLEMS);
}

export async function end(id: string): Promise<FormResult> {
  return change(HERE, (scope) => endSupport(scope, id), PROBLEMS);
}
