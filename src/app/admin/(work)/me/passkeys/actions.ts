'use server';

import type { PublicKeyCredentialCreationOptionsJSON } from '@simplewebauthn/server';
import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { cookieOf, keepStep } from '@/app/admin/signin/flow';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { people } from '@/lib/platform/people';
import { MOST_PASSKEYS } from '@/lib/platform/people/factors';
import { STEP_SECONDS } from '@/lib/platform/people/steps';
import { changeOwn } from '../work';

const PAGE = '/admin/me/passkeys';
const form = z.strictObject({ name: z.string().max(1000) });

type Asked = FormResult & { options?: PublicKeyCredentialCreationOptionsJSON };

export async function askOwnPasskey(): Promise<Asked> {
  let options: Asked['options'];
  const answer = await changeOwn(
    PAGE,
    async (staff) => {
      const asked = await people().me.askNewPasskey(staff);
      if (!asked) {
        return { message: (await getT())('security.passkeys.many', { count: MOST_PASSKEYS }) };
      }
      await keepStep('admin-passkey', asked.step, STEP_SECONDS.passkey_add);
      options = asked.options;
    },
    { stay: true },
  );
  return { ...answer, options };
}

export async function addOwnPasskey(name: string, answer: unknown): Promise<FormResult> {
  return changeOwn(PAGE, async (staff): Promise<FormResult | void> => {
    const t = await getT();
    if (typeof name !== 'string') return { message: t('security.passkeys.failed') };
    const input = { step: await cookieOf('admin-passkey'), answer, name };
    const { kind } = await people().me.addPasskey(staff, input);
    if (kind === 'name') return { errors: { name: t('security.account.nameProblem') } };
    if (kind === 'failed') return { message: t('security.passkeys.failed') };
  });
}

export async function renameOwnPasskey(id: string, data: FormData): Promise<FormResult> {
  return changeOwn(PAGE, async (staff): Promise<FormResult | void> => {
    if (await people().me.renamePasskey(staff, id, readForm(form, data).name)) return;
    return { errors: { name: (await getT())('security.account.nameProblem') } };
  });
}

export async function removeOwnPasskey(id: string): Promise<FormResult> {
  return changeOwn(PAGE, (staff) => people().me.removePasskey(staff, id));
}
