'use server';

import { z } from 'zod';
import { change } from '@/app/admin/run';
import type { FormResult } from '@/components/ui/form';
import { readForm } from '@/lib/http/read-form';
import { saveContact } from '@/lib/platform/product/settings';
import { PROBLEMS } from '../businesses/parts/problems';

const form = z.strictObject({ phone: z.string().max(200), email: z.string().max(500) });

export async function save(data: FormData): Promise<FormResult> {
  const typed = readForm(form, data);
  return change('/admin/settings', (scope, proof) => saveContact(scope, typed, proof), PROBLEMS);
}
