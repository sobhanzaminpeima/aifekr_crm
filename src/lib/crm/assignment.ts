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

const WORK = {
  deal: { name: 'deals', action: 'deal.view' },
  task: { name: 'tasks', action: 'task.view' },
  order: { name: 'orders', action: 'order.view' },
} as const;

export function transferWork(kind: keyof typeof WORK): TransferKind {
  const { name, action } = WORK[kind];
  return {
    name,
    count: ({ tx }, ownerId) =>
      kind === 'deal'
        ? tx.deal.count({ where: { ownerId } })
        : kind === 'task'
          ? tx.task.count({ where: { ownerId } })
          : tx.order.count({ where: { ownerId } }),
    async give(scope, from, to) {
      const { tx } = scope;
      const where = { ownerId: from };
      const places = { where, distinct: ['branchId' as const], select: { branchId: true } };
      const rows =
        kind === 'deal'
          ? await tx.deal.findMany(places)
          : kind === 'task'
            ? await tx.task.findMany(places)
            : await tx.order.findMany(places);
      if (!rows.length) return 0;
      const receiver = grantOf(
        await accessOf({ ...scope, actor: { type: 'user', id: to } }),
        action,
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
      const { count } =
        kind === 'deal'
          ? await tx.deal.updateMany({ where, data })
          : kind === 'task'
            ? await tx.task.updateMany({ where, data })
            : await tx.order.updateMany({ where, data });
      return count;
    },
  };
}
