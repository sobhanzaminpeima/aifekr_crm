import { authorize } from '@/lib/access';
import { checkProof, type Proof } from '@/lib/accounts/proof';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { startWork } from '@/lib/staff/work';

/** Everybody who owns this business now. */
export async function ownersOf({ tx }: TenantScope): Promise<string[]> {
  const rows = await tx.membership.findMany({
    where: { role: 'owner', status: 'active', user: { status: 'active' } },
    select: { userId: true },
    orderBy: { userId: 'asc' },
  });
  return rows.map(({ userId }) => userId);
}

/** For copies, exports, restores and the erasure: an owner who has just shown who it is. */
export async function requireOwner(s: TenantScope, proof: Proof): Promise<void> {
  checkProof(s, proof);
  const { access } = await startWork(s, 'data.export');
  if (access.role !== 'owner') throw new AppError('access.denied');
  await authorize(s, 'customer.view');
  await authorize(s, 'customer.contact_details');
}
