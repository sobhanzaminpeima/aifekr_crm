import type { PlatformScope } from '@/lib/db';
import { authorizePlatform } from '../authorize';

const RECENT = 30;

/**
 * What waits for a yes, the own wishes, and what was decided lately. Names are read now, so the one
 * who decides sees whom or what it is about and not only a number.
 */
export async function listApprovals(scope: PlatformScope) {
  const me = await authorizePlatform(scope, 'approval.view');
  const { tx } = scope;
  const now = new Date();
  const select = {
    id: true,
    action: true,
    targetType: true,
    targetId: true,
    details: true,
    reason: true,
    status: true,
    requestedById: true,
    createdAt: true,
    decidedAt: true,
    expiresAt: true,
    requestedBy: { select: { name: true } },
    decidedBy: { select: { name: true } },
  } as const;
  const open = await tx.platformApproval.findMany({
    where: { status: { in: ['waiting', 'approved'] }, expiresAt: { gt: now } },
    select,
    orderBy: { id: 'asc' },
    take: 200,
  });
  const past = await tx.platformApproval.findMany({
    where: {
      OR: [{ status: { in: ['refused', 'withdrawn', 'used'] } }, { expiresAt: { lte: now } }],
    },
    select,
    orderBy: { id: 'desc' },
    take: RECENT,
  });

  const idsOf = (type: string) => [
    ...new Set(
      [...open, ...past].filter((row) => row.targetType === type).map((row) => row.targetId),
    ),
  ];
  const people = await tx.platformStaff.findMany({
    where: { id: { in: idsOf('PlatformStaff') } },
    select: { id: true, name: true },
  });
  const businesses = await tx.business.findMany({
    where: { id: { in: idsOf('Business') } },
    select: { id: true, name: true },
  });
  const names = new Map([...people, ...businesses].map(({ id, name }) => [id, name]));

  const show = (row: (typeof open)[number]) => ({
    ...row,
    isMine: row.requestedById === me.staffId,
    target: names.get(row.targetId) ?? null,
    isOver: row.expiresAt <= now && (row.status === 'waiting' || row.status === 'approved'),
  });
  return {
    waiting: open
      .filter((row) => row.status === 'waiting' && row.requestedById !== me.staffId)
      .map(show),
    mine: open.filter((row) => row.requestedById === me.staffId).map(show),
    past: past.map(show),
    canDecide: !me.isEmergency,
  };
}
export type ShownApproval = Awaited<ReturnType<typeof listApprovals>>['mine'][number];
