'use server';

import type { FormResult } from '@/components/ui/form';
import { getT } from '@/lib/i18n/server';
import { people } from '@/lib/platform/people';
import { changeOwn } from '../work';

/** The answer is the only place where the codes can be read. */
export async function makeOwnCodes(): Promise<FormResult & { codes?: string[] }> {
  let codes: string[] = [];
  const answer = await changeOwn(
    '/admin/me/codes',
    async (staff) => {
      const made = await people().me.newCodes(staff);
      if (made.kind === 'busy') return { message: (await getT())('security.busy') };
      codes = made.codes;
    },
    { stay: true },
  );
  return { ...answer, codes };
}
