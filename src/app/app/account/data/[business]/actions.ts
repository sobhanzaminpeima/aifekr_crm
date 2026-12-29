'use server';

import { spend } from '@/lib/accounts/heavy';
import { requireProof } from '@/lib/accounts/proof';
import type { FormResult } from '@/components/ui/form';
import { withTenant } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { requestExport } from '@/lib/pilot/archive';
import { requireClosedOwner } from '@/lib/pilot/closed';
import { change } from '../../work';

export async function askClosedExport(businessId: string): Promise<FormResult> {
  return change(`/app/account/data/${businessId}`, async (person) => {
    const proof = requireProof(person);
    try {
      const scope = { businessId, actor: { type: 'user', id: person.userId } } as const;
      await withTenant(scope, (s) => requireClosedOwner(s, proof));
      await spend(person.userId, 'backup');
      await withTenant(scope, async (s) => {
        await requireClosedOwner(s, proof);
        await requestExport(s);
      });
    } catch (error) {
      if (!(error instanceof AppError) || error.code === 'proof.needed') throw error;
      const t = await getT();
      return {
        message: t(
          error.code === 'limit.reached' ? 'pilot.problems.limit' : 'ui.noPermission.title',
        ),
      };
    }
  });
}
