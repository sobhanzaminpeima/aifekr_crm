import { checkProof, type Proof } from '@/lib/accounts/proof';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';

// A suspended business has no rights at all: accessOf() gives none. But its data belongs to it, so an
// owner can still take it along. This file is the only way in, and it leads to the export alone.

/** Is the actor an active owner of this business, while it is suspended? */
export async function ownsClosed({ tx, actor, businessId }: TenantScope) {
  if (actor.type !== 'user') return null;
  const found = await tx.membership.findFirst({
    where: {
      userId: actor.id,
      role: 'owner',
      status: 'active',
      user: { status: 'active' },
      business: { id: businessId, status: 'suspended' },
    },
    select: { business: { select: { name: true, region: true } } },
  });
  return found?.business ?? null;
}

export async function requireClosedOwner(s: TenantScope, proof: Proof): Promise<void> {
  checkProof(s, proof);
  if (!(await ownsClosed(s))) throw new AppError('access.denied');
}
