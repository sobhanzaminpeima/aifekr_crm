import { Prisma } from '@/lib/db';

/** Where a page of a long list begins or ends: the time and the id of a row. */
type Row = { id: string; createdAt: Date };
/** Marks from the address of a page: the older rows after one, or the newer ones before one. */
export type Marks = { older?: string; newer?: string };

const MARK = /^(\d{1,14})_([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/;
export const markOf = ({ createdAt, id }: Row): string => `${createdAt.getTime()}_${id}`;

/** A mark that nobody made here is the same as none. */
function place(mark: string | undefined): Prisma.Sql | null {
  const [, time, id] = MARK.exec(mark ?? '') ?? [];
  if (!time || !id) return null;
  return Prisma.sql`(${new Date(Number(time)).toISOString()}::timestamptz, ${id}::uuid)`;
}

/**
 * The condition and the order for one page, for a table with "createdAt" and "id". A late page is as
 * quick as the first one, and new rows move nothing.
 */
export function pageSql(marks: Marks): { where: Prisma.Sql | null; order: Prisma.Sql } {
  const newer = place(marks.newer);
  if (newer) {
    return {
      where: Prisma.sql`("createdAt", "id") > ${newer}`,
      order: Prisma.sql`"createdAt", "id"`,
    };
  }
  const older = place(marks.older);
  return {
    where: older && Prisma.sql`("createdAt", "id") < ${older}`,
    order: Prisma.sql`"createdAt" desc, "id" desc`,
  };
}

/** From one row more than the page holds: the page, newest first, and the marks of its neighbours. */
export function toPage<Found extends Row>(found: readonly Found[], limit: number, marks: Marks) {
  const isBack = place(marks.newer) !== null;
  const isInside = isBack || place(marks.older) !== null;
  const more = found.length > limit;
  const page = found.slice(0, limit);
  const rows = isBack ? page.toReversed() : page;
  const [first, last] = [rows[0], rows.at(-1)];
  return {
    rows,
    newer: first && (isBack ? more : isInside) ? markOf(first) : undefined,
    older: last && (isBack || more) ? markOf(last) : undefined,
  };
}
