'use server';

import type { FormResult } from '@/components/ui/form';
import { requireProof } from '@/lib/accounts/proof';
import { getT } from '@/lib/i18n/server';
import { security } from '@/lib/security';
import { change } from '../work';

/** The answer is the only place where the codes can be read. */
export async function makeRecoveryCodes(): Promise<FormResult & { codes?: string[] }> {
  let codes: string[] = [];
  const answer = await change(
    '/app/account/codes',
    async (person) => {
      const made = await security().account.newRecoveryCodes(person, requireProof(person));
      if (made.kind === 'busy') return { message: (await getT())('security.busy') };
      codes = made.codes;
    },
    { stay: true },
  );
  return { ...answer, codes };
}
