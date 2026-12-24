import { z } from 'zod';
import { accessOf } from '@/lib/access';
import type { AnnouncementKind, TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';

/** More than two lines above every page would hide the page. The next ones come after reading. */
const SHOWN = 2;
const ORDER: Record<AnnouncementKind, number> = { important: 0, maintenance: 1, news: 2 };

/**
 * What the platform tells this person now and they have not read yet: the important first. Time,
 * region and plan are already right, because the database shows a business no others.
 */
export async function announcementsFor(scope: TenantScope) {
  const access = await accessOf(scope);
  if (!access || scope.actor.type !== 'user') return [];
  const { tx, businessId, actor } = scope;
  const rows = await tx.announcement.findMany({
    where: {
      ...(access.role !== 'owner' && { ownersOnly: false }),
      reads: { none: { businessId, userId: actor.id } },
    },
    orderBy: { startsAt: 'desc' },
    take: 20,
    select: {
      id: true,
      kind: true,
      titleFa: true,
      titleEn: true,
      textFa: true,
      textEn: true,
      startsAt: true,
    },
  });
  return rows.toSorted((a, b) => ORDER[a.kind] - ORDER[b.kind]).slice(0, SHOWN);
}

/** This person has seen it, in this business. Twice is the same as once. */
export async function markRead(scope: TenantScope, id: string): Promise<void> {
  const { tx, businessId, actor } = scope;
  const access = await accessOf(scope);
  if (!access || actor.type !== 'user') throw new AppError('access.denied');
  const row = z.uuid().safeParse(id).success
    ? await tx.announcement.findFirst({
        where: { id, ...(access.role !== 'owner' && { ownersOnly: false }) },
        select: { id: true },
      })
    : null;
  if (!row) throw new AppError('not_found');
  await tx.announcementRead.createMany({
    data: [{ businessId, announcementId: id, userId: actor.id }],
    skipDuplicates: true,
  });
}
