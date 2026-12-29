import type { PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { askApproval, useApproval as consumeApproval, type Wanted } from '../approvals';
import { authorizePlatform } from '../authorize';
import { openForWork, writeBoth } from '../business/open';
import type { PlatformProof } from '../proof';

const wanted = (id: string, businessId: string): Wanted => ({
  action: 'business.erase',
  targetType: 'ErasureRequest',
  targetId: id,
  details: { businessId },
});

/** The wishes of owners to delete everything. Nothing is deleted from /admin. */
export async function readErasures(scope: PlatformScope) {
  await authorizePlatform(scope, 'erasure.view');
  const rows = await scope.tx.erasureRequest.findMany({
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  const names = await scope.tx.business.findMany({
    where: { id: { in: rows.map(({ businessId }) => businessId) } },
    select: { id: true, name: true },
  });
  const mine = await scope.tx.platformApproval.findMany({
    where: {
      action: 'business.erase',
      requestedById: scope.actor.id,
      status: { in: ['waiting', 'approved'] },
      expiresAt: { gt: new Date() },
    },
    select: { targetId: true, status: true },
  });
  const needsSecond = await scope.secondPersonExists();
  return rows.map((row) => {
    const own = mine.find(({ targetId }) => targetId === row.id);
    return {
      id: row.id,
      businessId: row.businessId,
      name: names.find(({ id }) => id === row.businessId)?.name ?? null,
      status: row.status,
      createdAt: row.createdAt,
      readyAt: row.readyAt,
      erasedAt: row.erasedAt,
      step: own?.status === 'approved' || !needsSecond ? 'free' : own ? 'waiting' : 'needed',
    } as const;
  });
}
export type ErasureRow = Awaited<ReturnType<typeof readErasures>>[number];

async function waitingRow({ tx }: PlatformScope, id: string) {
  const row = await tx.erasureRequest.findFirst({ where: { id, status: 'waiting' } });
  if (!row) throw new AppError('not_found');
  return row;
}

export async function askToErase(
  scope: PlatformScope,
  { id, reason }: { id: string; reason: string },
  proof?: PlatformProof,
): Promise<void> {
  await authorizePlatform(scope, 'business.erase', proof);
  const row = await waitingRow(scope, id);
  await askApproval(scope, wanted(id, row.businessId), reason, proof);
}

/**
 * Says that the operator may delete when the time is over. Until then an owner can still take it
 * back. The deletion itself is tools/erase-business.ts, which works with another role.
 */
export async function approveErasure(
  scope: PlatformScope,
  id: string,
  proof?: PlatformProof,
): Promise<void> {
  await authorizePlatform(scope, 'business.erase', proof);
  const row = await waitingRow(scope, id);
  const business = await openForWork(scope, row.businessId);
  const approvalId = await consumeApproval(scope, wanted(id, row.businessId));
  const { count } = await business.own.erasureRequest.updateMany({
    where: { id, status: 'waiting' },
    data: { status: 'approved', approvedById: scope.actor.id, approvedAt: new Date() },
  });
  if (count !== 1) throw new AppError('not_found');
  await scope.alertOwners(row.businessId, 'erasure_approved', {});
  await writeBoth(scope, business, {
    action: 'business.erase',
    before: { status: 'waiting' },
    after: { status: 'approved', readyAt: row.readyAt.toISOString(), approvalId },
  });
}
