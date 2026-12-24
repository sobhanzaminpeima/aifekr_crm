'use server';

import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { passwordProblem } from '@/app/admin/signin/password-problem';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { people } from '@/lib/platform/people';
import { requirePlatformProof } from '@/lib/platform/proof';
import { changeOwn } from '../work';

const form = z.strictObject({ password: z.string().max(1000), again: z.string().max(1000) });

export async function saveOwnPassword(data: FormData): Promise<FormResult> {
  return changeOwn('/admin/me/password', async (staff): Promise<FormResult | void> => {
    requirePlatformProof(staff);
    const t = await getT();
    const { password, again } = readForm(form, data);
    if (password !== again) return { errors: { again: t('security.password.different') } };
    const result = await people().me.setPassword(staff, password);
    if (result.kind !== 'saved') return passwordProblem(t, result);
  });
}
