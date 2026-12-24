'use server';

import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { readForm } from '@/lib/http/read-form';
import { acceptSupport, endSupport, openSupport, refuseSupport } from '@/lib/support/access';
import { change } from './work';

const short = z.string().max(20);
const givenFields = { hours: short.optional(), scope: short.optional() };
const acceptForm = z.strictObject(givenFields);
const openForm = z.strictObject({ ...givenFields, reason: z.string().max(5_000) });
const given = ({ hours, scope }: { hours?: string; scope?: string }) => ({
  hours: Number(hours || NaN),
  scope: scope ?? '',
});

export async function accept(id: string, data: FormData): Promise<FormResult> {
  const fields = given(readForm(acceptForm, data));
  return change((scope, proof) => acceptSupport(scope, { id, ...fields, proof }));
}

export async function refuse(id: string): Promise<FormResult> {
  return change((scope) => refuseSupport(scope, id));
}

export async function open(data: FormData): Promise<FormResult> {
  const { reason, ...rest } = readForm(openForm, data);
  return change((scope, proof) => openSupport(scope, { reason, ...given(rest), proof }));
}

export async function end(id: string): Promise<FormResult> {
  return change((scope) => endSupport(scope, id));
}
