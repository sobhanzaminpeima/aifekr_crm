import { AppError } from '@/lib/errors';
import type { Grant } from '.';

type Id = string | null | undefined;
/** Where a table keeps the branch and the person of a record. */
export type Columns = { branch?: string; person?: string };

const USUAL = { branch: 'branchId', person: 'ownerId' } as const;

/**
 * The condition for a query, so that lists, counts, sums and exports hold only permitted records:
 * `where: { AND: [limitTo(grant), filter] }`. Use AND: a filter from outside with the same field
 * must not replace this condition. A record without a branch or person is only for people without
 * that limit.
 */
export function limitTo(grant: Grant, columns: Columns = {}) {
  const { branch, person } = { ...USUAL, ...columns };
  return {
    AND: [
      ...(grant.branches === 'all' ? [] : [{ [branch]: { in: [...grant.branches] } }]),
      ...(grant.owner === null ? [] : [{ [person]: grant.owner }]),
    ],
  };
}

/** The same rule for one record that is already read. */
export function covers(grant: Grant, record: { branchId?: Id; ownerId?: Id }): boolean {
  const { branchId, ownerId } = record;
  if (grant.branches !== 'all' && !(branchId && grant.branches.includes(branchId))) return false;
  return grant.owner === null || ownerId === grant.owner;
}

/**
 * Gives the record back, or throws "not_found": the same for an id that does not exist and for a
 * record of another branch or person. So trying out ids tells nothing.
 */
export function onlyAllowed<Row extends { branchId?: Id; ownerId?: Id }>(
  grant: Grant,
  record: Row | null | undefined,
): Row {
  if (!record || !covers(grant, record)) throw new AppError('not_found');
  return record;
}
