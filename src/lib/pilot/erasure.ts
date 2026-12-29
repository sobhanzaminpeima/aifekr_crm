import type { Proof } from '@/lib/accounts/proof';
import { raiseAlert } from '@/lib/alerts';
import { writeAudit } from '@/lib/audit';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { isTypedRight } from '@/lib/text/typed';
import { ownersOf, requireOwner } from './owners';

export const WAITING_DAYS = 30;

export const openErasure = ({ tx }: TenantScope) =>
  tx.erasureRequest.findFirst({
    where: { status: { in: ['waiting', 'approved'] } },
    select: { id: true, status: true, readyAt: true, createdAt: true },
  });

/** Starts the waiting time. Until its end nothing changes, and every owner can take it back. */
export async function requestErasure(s: TenantScope, proof: Proof, typed: string): Promise<void> {
  await requireOwner(s, proof);
  const { name } = await s.tx.business.findUniqueOrThrow({
    where: { id: s.businessId },
    select: { name: true },
  });
  if (!isTypedRight(typed, name)) throw new AppError('business.typed');
  if (await openErasure(s)) throw new AppError('crm.conflict');
  const now = await databaseNow(s.tx);
  const readyAt = new Date(now.getTime() + WAITING_DAYS * 86_400_000);
  await s.tx.erasureRequest.createMany({
    data: [{ businessId: s.businessId, requestedBy: s.actor.id, readyAt }],
  });
  await writeAudit(s, {
    action: 'business.eraseAsked',
    targetType: 'Business',
    targetId: s.businessId,
    after: { readyAt: readyAt.toISOString() },
  });
  for (const owner of await ownersOf(s)) await raiseAlert(s, owner, 'erasure_requested', {});
}

/** Also after our people have agreed. Stopping needs no proof: it must be easy. */
export async function cancelErasure(s: TenantScope): Promise<void> {
  if (!(await ownersOf(s)).includes(s.actor.id)) throw new AppError('access.denied');
  const { count } = await s.tx.erasureRequest.updateMany({
    where: { status: { in: ['waiting', 'approved'] } },
    data: { status: 'cancelled', cancelledAt: await databaseNow(s.tx) },
  });
  if (!count) throw new AppError('not_found');
  await writeAudit(s, {
    action: 'business.eraseCancelled',
    targetType: 'Business',
    targetId: s.businessId,
  });
  for (const owner of await ownersOf(s)) await raiseAlert(s, owner, 'erasure_cancelled', {});
}
