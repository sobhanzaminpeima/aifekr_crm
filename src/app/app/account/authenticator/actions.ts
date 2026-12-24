'use server';

import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { requireProof } from '@/lib/accounts/proof';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { security } from '@/lib/security';
import { change } from '../work';

const PAGE = '/app/account/authenticator';
const form = z.strictObject({ code: z.string().max(100) });

/** Makes a key, or another one instead of it. The page then shows it. */
export async function startAuthenticator(): Promise<FormResult> {
  return change(PAGE, async (person) => {
    if (await security().account.startAuthenticator(person, requireProof(person))) return;
    return { message: (await getT())('security.authenticator.exists') };
  });
}

/** The page stays as it is while it shows new recovery codes. */
export async function confirmAuthenticator(
  data: FormData,
): Promise<FormResult & { codes?: string[] }> {
  let codes: string[] = [];
  const answer = await change(
    PAGE,
    async (person) => {
      const proof = requireProof(person);
      const t = await getT();
      const { code } = readForm(form, data);
      const result = await security().account.confirmAuthenticator(person, proof, code);
      switch (result.kind) {
        case 'wrong':
          return { errors: { code: t('security.authenticator.wrong') } };
        case 'not_a_code':
          return { errors: { code: t('security.authenticator.notACode') } };
        case 'expired':
          return { message: t('security.authenticator.expired') };
        case 'busy':
          return { message: t('security.busy') };
      }
      codes = result.codes;
    },
    { stay: true },
  );
  return { ...answer, codes };
}

export async function removeAuthenticator(): Promise<FormResult> {
  return change(PAGE, (person) =>
    security().account.removeAuthenticator(person, requireProof(person)),
  );
}
