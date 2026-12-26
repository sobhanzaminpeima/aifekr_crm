import { accessOf, authorize, grantOf } from '@/lib/access';
import { Prisma, type TenantScope } from '@/lib/db';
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

/** The tables with an owner and a branch. The names come from here only, never from outside. */
const WORK = {
  deal: { name: 'deals', table: 'Deal', action: 'deal.view' },
  task: { name: 'tasks', table: 'Task', action: 'task.view' },
  order: { name: 'orders', table: 'Order', action: 'order.view' },
  quote: { name: 'quotes', table: 'Quote', action: 'quote.view' },
  invoice: { name: 'invoices', table: 'Invoice', action: 'invoice.view' },
  cheque: { name: 'cheques', table: 'Cheque', action: 'payment.view' },
  contract: { name: 'contracts', table: 'Contract', action: 'contract.view' },
} as const;

export function transferWork(kind: keyof typeof WORK): TransferKind {
  const { name, table, action } = WORK[kind];
  const from = Prisma.raw(`"${table}"`);
  return {
    name,
    async count({ tx }, ownerId) {
      const [row] = await tx.$queryRaw<{ count: number }[]>`
        select count(*)::int as "count" from ${from} where "ownerId" = ${ownerId}::uuid`;
      return row!.count;
    },
    async give(scope, giver, to) {
      const { tx } = scope;
      const rows = await tx.$queryRaw<{ branchId: string }[]>`
        select distinct "branchId"::text from ${from} where "ownerId" = ${giver}::uuid`;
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
      return tx.$executeRaw`
        update ${from} set "ownerId" = ${to}::uuid, "version" = "version" + 1, "updatedAt" = now()
        where "ownerId" = ${giver}::uuid`;
    },
  };
}
