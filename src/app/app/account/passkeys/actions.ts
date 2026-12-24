'use server';

import type { PublicKeyCredentialCreationOptionsJSON } from '@simplewebauthn/server';
import { cookies } from 'next/headers';
import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { cookieOf } from '@/app/signin/code/arrive';
import { requireProof } from '@/lib/accounts/proof';
import { hostCookie } from '@/lib/http/cookies';
import { readForm } from '@/lib/http/read-form';
import { getT } from '@/lib/i18n/server';
import { security } from '@/lib/security';
import { MOST_PASSKEYS } from '@/lib/security/account';
import { STEP_SECONDS } from '@/lib/security/steps';
import { change } from '../work';

const PAGE = '/app/account/passkeys';
const form = z.strictObject({ name: z.string().max(1000) });

type Asked = FormResult & { options?: PublicKeyCredentialCreationOptionsJSON };

export async function askNewPasskey(): Promise<Asked> {
  let options: Asked['options'];
  const answer = await change(
    PAGE,
    async (person) => {
      const asked = await security().account.askNewPasskey(person, requireProof(person));
      if (!asked) {
        return { message: (await getT())('security.passkeys.many', { count: MOST_PASSKEYS }) };
      }
      const maxAgeSeconds = STEP_SECONDS.passkey_add;
      (await cookies()).set(hostCookie('passkey', asked.step, { maxAgeSeconds }));
      options = asked.options;
    },
    { stay: true },
  );
  return { ...answer, options };
}

type Added = FormResult & { codes?: string[] };

/** The page stays as it is while it shows new recovery codes. */
export async function addPasskey(name: string, answer: unknown): Promise<Added> {
  let codes: string[] = [];
  const result = await change(
    PAGE,
    async (person) => {
      const proof = requireProof(person);
      const t = await getT();
      if (typeof name !== 'string') return { message: t('security.passkeys.failed') };
      const input = { step: await cookieOf('passkey'), answer, name };
      const added = await security().account.addPasskey(person, proof, input);
      if (added.kind === 'name') return { errors: { name: t('security.account.nameProblem') } };
      if (added.kind === 'busy') return { message: t('security.busy') };
      if (added.kind === 'failed') return { message: t('security.passkeys.failed') };
      codes = added.codes;
    },
    { stay: true },
  );
  return { ...result, codes };
}

export async function renamePasskey(id: string, data: FormData): Promise<FormResult> {
  return change(PAGE, async (person) => {
    if (await security().account.renamePasskey(person, id, readForm(form, data).name)) return;
    return { errors: { name: (await getT())('security.account.nameProblem') } };
  });
}

export async function removePasskey(id: string): Promise<FormResult> {
  return change(PAGE, (person) =>
    security().account.removePasskey(person, requireProof(person), id),
  );
}
