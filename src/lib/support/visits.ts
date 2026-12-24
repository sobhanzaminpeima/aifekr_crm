import { Prisma, type TenantScope } from '@/lib/db';
import { pageSql, toPage, type Marks } from './marks';

export const VISITS_PAGE = 30;

/**
 * Everything that a person of our support can open in a business, as withSupport() writes it into the
 * log of the owner. Each has a text under support.visits; a test checks that.
 */
export const VISITS = ['overview'] as const;
export type Visit = (typeof VISITS)[number];

type VisitRow = { id: string; staffName: string; what: string; createdAt: Date };

/** One page of the visits, the newest first. The caller has checked the permission. */
export async function readVisits({ tx, businessId }: TenantScope, marks: Marks) {
  const { where, order } = pageSql(marks);
  const found = await tx.$queryRaw<VisitRow[]>`
    select "id"::text, "staffName", "what", "createdAt" from "SupportLog"
    where "businessId" = ${businessId}::uuid ${where ? Prisma.sql`and ${where}` : Prisma.empty}
    order by ${order} limit ${VISITS_PAGE + 1}`;
  return toPage(found, VISITS_PAGE, marks);
}
