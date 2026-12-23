import { accessOf, authorize, grantOf, type Access, type Action, type Grant } from '@/lib/access';
import { lockBusiness } from '@/lib/business/lock';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';

/**
 * Changes of staff, invitations and roles of one business run one after the other. So nobody can use
 * a right that another request is just taking away, and a role cannot be given while it is deleted.
 * Always the first lock of a transaction, so that two of them never wait for each other.
 */
export const lockStaff = (scope: TenantScope): Promise<void> => lockBusiness(scope);

/** Every change of staff starts with this. The right counts as it is after the wait. */
export async function startWork(
  scope: TenantScope,
  action: Action,
): Promise<{ access: Access; grant: Grant }> {
  await authorize(scope, action);
  await lockStaff(scope);
  const access = await accessOf(scope);
  const grant = grantOf(access, action);
  if (!access || !grant) throw new AppError('access.denied');
  return { access, grant };
}

/** For reading: the permission, and what the same person may do besides. */
export async function startReading(scope: TenantScope, action: Action) {
  const grant = await authorize(scope, action);
  const access = await accessOf(scope);
  if (!access) throw new AppError('access.denied');
  return { access, grant };
}

/**
 * Whom somebody sees: with all branches everybody, otherwise the people and the invitations of the
 * own branches. Somebody who works in all branches belongs to none of them.
 */
export const seenWith = ({ branches }: Grant) =>
  branches === 'all'
    ? {}
    : {
        branchScope: 'chosen' as const,
        branches: { some: { branchId: { in: [...branches] } } },
      };
