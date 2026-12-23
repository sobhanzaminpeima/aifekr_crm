'use server';

import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { security } from '@/lib/security';
import { change } from './work';

const form = z.strictObject({ name: z.string().max(1000) });

export async function saveName(data: FormData): Promise<FormResult> {
  return change('/app/account', async (person) => {
    if (await security().account.rename(person, readForm(form, data).name)) return;
    return { errors: { name: (await getT())('security.account.nameProblem') } };
  });
}
