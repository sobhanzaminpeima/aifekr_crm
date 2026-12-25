import { accessOf, authorize, grantOf } from '@/lib/access';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import type { TransferKind } from '@/lib/staff/transfer';

/** Read the recipient's current scope. All writes still use the initiating actor. */
export async function recipientBranches(scope: TenantScope, userId: string) {
  const access = await accessOf({ ...scope, actor: { type: 'user', id: userId } });
  return grantOf(access, 'customer.view')?.branches ?? [];
}

export const transferContacts: TransferKind = {
  name: 'contacts',
  count: ({ tx }, userId) => tx.contact.count({ where: { ownerId: userId } }),
  async give(scope, from, to) {
    const where = { ownerId: from };
    if (!(await scope.tx.contact.count({ where }))) return 0;
    const manager = await authorize(scope, 'staff.edit');
    if (
      manager.branches !== 'all' &&
      (await scope.tx.contact.count({
        where: { ...where, branchId: { notIn: [...manager.branches] } },
      }))
    )
      throw new AppError('access.denied');
    const branches = await recipientBranches(scope, to);
    if (
      branches !== 'all' &&
      (!branches.length ||
        (await scope.tx.contact.count({ where: { ...where, branchId: { notIn: [...branches] } } })))
    )
      throw new AppError('staff.wrong_receiver');
    return (
      await scope.tx.contact.updateMany({ where, data: { ownerId: to, version: { increment: 1 } } })
    ).count;
  },
};
