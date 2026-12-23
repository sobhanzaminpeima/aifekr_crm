'use server';

import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { changeBusiness } from '@/lib/business/settings';
import { readForm } from '@/lib/http/read-form';
import { change } from '../work';

const form = z.strictObject({ name: z.string().max(1000), industry: z.string().max(100) });

export async function saveBusiness(data: FormData): Promise<FormResult> {
  return change('/app/settings/business', (scope) => changeBusiness(scope, readForm(form, data)));
}
