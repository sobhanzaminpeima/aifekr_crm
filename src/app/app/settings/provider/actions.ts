'use server';

import { requireMember } from '@/lib/accounts/server';
import { AppError } from '@/lib/errors';
import { decideMove, leaveProvider } from '@/lib/resellers/provider';
import { memberWork } from '../../products/work';
import { proofOf } from '../../staff/server';
import { PROVIDER } from './work';

async function proof() {
  const found = proofOf(await requireMember());
  if (!found) throw new AppError('proof.needed');
  return found;
}
export async function decide(business: string, id: string, yes: boolean) {
  return memberWork(
    business,
    async (s) => decideMove(s, id, yes === true, await proof()),
    PROVIDER,
  );
}
export async function leave(business: string) {
  return memberWork(business, async (s) => leaveProvider(s, await proof()), PROVIDER);
}
