'use server';

import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { security } from '@/lib/security';
import { addressOf, arrive, browserOf, waitText } from '../code/arrive';
import { readPhone } from '../code/ask';

const form = z.strictObject({ phone: z.string().max(100), password: z.string().max(1000) });

export async function enterPassword(next: string, data: FormData): Promise<FormResult> {
  const t = await getT();
  const { password, ...typed } = readForm(form, data);
  const phone = await readPhone(typed.phone);
  if ('problem' in phone || !password) {
    return {
      errors: {
        ...('problem' in phone && { phone: phone.problem }),
        ...(!password && { password: t('security.passwordStep.empty') }),
      },
    };
  }
  const result = await security().signIn.withPassword({
    phone: phone.e164,
    password,
    address: await addressOf(),
    browser: await browserOf(),
  });
  switch (result.kind) {
    case 'wait':
      return { message: await waitText(result.seconds) };
    case 'wrong':
      return { message: t('security.passwordStep.wrong') };
    case 'busy':
      return { message: t('security.busy') };
    case 'closed':
      return { message: t('signin.closedAccount') };
    default:
      return arrive(next, result, 'signin');
  }
}
