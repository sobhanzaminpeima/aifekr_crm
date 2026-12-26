'use server';

import { z } from 'zod';
import { change } from '@/app/admin/run';
import type { FormResult } from '@/components/ui/form';
import { readForm } from '@/lib/http/read-form';
import { approveErasure, askToErase } from '@/lib/platform/operations/erasures';

const HERE = '/admin/erasures';
const reasonForm = z.strictObject({ reason: z.string().max(5000) });

export async function askForErasure(id: string, data: FormData): Promise<FormResult> {
  const { reason } = readForm(reasonForm, data);
  return change(HERE, (scope, proof) =>
    askToErase(scope, { id: z.uuid().parse(id), reason }, proof),
  );
}
export async function acceptErasure(id: string): Promise<FormResult> {
  return change(HERE, (scope, proof) => approveErasure(scope, z.uuid().parse(id), proof));
}
