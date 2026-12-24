'use server';

import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { people } from '@/lib/platform/people';
import { changeOwn } from '../work';

const PAGE = '/admin/me/authenticator';
const form = z.strictObject({ code: z.string().max(100) });

/** Makes a key, or another one instead of it. The page then shows it. */
export async function startOwnApp(): Promise<FormResult> {
  return changeOwn(PAGE, (staff) => people().me.startAuthenticator(staff));
}

export async function confirmOwnApp(data: FormData): Promise<FormResult> {
  return changeOwn(PAGE, async (staff): Promise<FormResult | void> => {
    const { kind } = await people().me.confirmAuthenticator(staff, readForm(form, data).code);
    const t = await getT();
    switch (kind) {
      case 'wrong':
        return { errors: { code: t('security.authenticator.wrong') } };
      case 'not_a_code':
        return { errors: { code: t('security.authenticator.notACode') } };
      case 'expired':
        return { message: t('security.authenticator.expired') };
    }
  });
}

export async function removeOwnApp(): Promise<FormResult> {
  return changeOwn(PAGE, (staff) => people().me.removeAuthenticator(staff));
}
