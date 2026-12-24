'use server';

import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { requireProof } from '@/lib/accounts/proof';
import { MAX_LENGTH, MIN_LENGTH } from '@/lib/credentials';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { security } from '@/lib/security';
import { change } from '../work';

const PAGE = '/app/account/password';
const form = z.strictObject({ password: z.string().max(1000), again: z.string().max(1000) });

export async function savePassword(data: FormData): Promise<FormResult> {
  return change(PAGE, async (person): Promise<FormResult | void> => {
    const proof = requireProof(person);
    const t = await getT();
    const { password, again } = readForm(form, data);
    if (password !== again) return { errors: { again: t('security.password.different') } };
    const result = await security().account.setPassword(person, proof, password);
    switch (result.kind) {
      case 'too_short':
        return { errors: { password: t('security.password.tooShort', { min: MIN_LENGTH }) } };
      case 'too_long':
        return { errors: { password: t('security.password.tooLong', { max: MAX_LENGTH }) } };
      case 'leaked':
        return { errors: { password: t('security.password.leaked') } };
      case 'busy':
        return { message: t('security.busy') };
    }
  });
}

export async function removePassword(): Promise<FormResult> {
  return change(PAGE, (person) => security().account.removePassword(person, requireProof(person)));
}
