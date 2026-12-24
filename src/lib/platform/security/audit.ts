import { z } from 'zod';
import { idsIn, readLog, type AuditRow, type LogFilter } from '@/lib/audit/search';
import { Prisma, type PlatformScope } from '@/lib/db';
import { authorizePlatform } from '@/lib/platform/authorize';

export type PlatformAuditFilter = Pick<
  LogFilter,
  'action' | 'from' | 'until' | 'older' | 'newer'
> & {
  staffId?: string;
  businessId?: string;
};
export const isBusinessId = (id: string): boolean => z.uuid().safeParse(id).success;
const NOBODY = '00000000-0000-0000-0000-000000000000';
/** Something that is not an id finds nothing. Leaving it out would show everything instead. */
const idOr = (id: string | undefined) => id && (isBusinessId(id) ? id : NOBODY);

/** The names of our people and of businesses. Of a customer the platform keeps only the id. */
export async function platformNames({ tx }: PlatformScope, rows: readonly AuditRow[]) {
  const among = { in: idsIn(rows) };
  const wanted = { where: { id: among }, select: { id: true, name: true } } as const;
  const found = [
    ...(await tx.platformStaff.findMany(wanted)),
    ...(await tx.business.findMany(wanted)),
  ];
  return new Map(found.map(({ id, name }) => [id, name]));
}

/** One page of the log of the platform, the newest first. Nobody can change it, also not here. */
export async function searchPlatformAudit(scope: PlatformScope, filter: PlatformAuditFilter = {}) {
  await authorizePlatform(scope, 'audit.view');
  const { staffId, businessId, ...rest } = filter;
  const [staff, business] = [idOr(staffId), idOr(businessId)];
  const page = await readLog(scope, 'platform', Prisma.sql`true`, {
    ...rest,
    ...(staff && { actorType: 'support', actorId: staff }),
    ...(business && { target: { type: 'Business', id: business } }),
  });
  return { ...page, names: await platformNames(scope, page.rows) };
}

/** Everybody of us, for the choice of a person. */
export async function staffInAudit(scope: PlatformScope) {
  await authorizePlatform(scope, 'audit.view');
  return scope.tx.platformStaff.findMany({
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
    take: 500,
  });
}
