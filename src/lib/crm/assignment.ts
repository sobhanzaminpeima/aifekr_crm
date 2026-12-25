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

export function transferWork(kind: 'deal' | 'task'): TransferKind {
  return {
    name: kind === 'deal' ? 'deals' : 'tasks',
    count: ({ tx }, ownerId) =>
      kind === 'deal'
        ? tx.deal.count({ where: { ownerId } })
        : tx.task.count({ where: { ownerId } }),
    async give(scope, from, to) {
      const { tx } = scope;
      const where = { ownerId: from };
      const rows =
        kind === 'deal'
          ? await tx.deal.findMany({ where, distinct: ['branchId'], select: { branchId: true } })
          : await tx.task.findMany({ where, distinct: ['branchId'], select: { branchId: true } });
      if (!rows.length) return 0;
      const receiver = grantOf(
        await accessOf({ ...scope, actor: { type: 'user', id: to } }),
        kind === 'deal' ? 'deal.view' : 'task.view',
      );
      const sender = await authorize(scope, 'staff.edit');
      if (
        !receiver ||
        [receiver, sender].some((grant) =>
          rows.some(
            ({ branchId }) => grant.branches !== 'all' && !grant.branches.includes(branchId),
          ),
        )
      )
        throw new AppError('staff.wrong_receiver');
      const data = { ownerId: to, version: { increment: 1 } };
      return (
        kind === 'deal'
          ? await tx.deal.updateMany({ where, data })
          : await tx.task.updateMany({ where, data })
      ).count;
    },
  };
}
