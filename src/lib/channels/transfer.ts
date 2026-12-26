import { accessOf, authorize, grantOf } from '@/lib/access';
import { AppError } from '@/lib/errors';
import type { TransferKind } from '@/lib/staff/transfer';

/** Conversations and channels of somebody who leaves. New messages then reach the new person. */
export function transferInbox(kind: 'conversations' | 'channels'): TransferKind {
  return {
    name: kind,
    count: ({ tx }, ownerId) =>
      kind === 'channels'
        ? tx.channelConnection.count({ where: { ownerId } })
        : tx.conversation.count({ where: { ownerId } }),
    async give(scope, from, to) {
      const { tx } = scope;
      const where = { ownerId: from };
      const rows = await (kind === 'channels'
        ? tx.channelConnection.findMany({
            where,
            distinct: ['branchId'],
            select: { branchId: true },
          })
        : tx.conversation.findMany({ where, distinct: ['branchId'], select: { branchId: true } }));
      if (!rows.length) return 0;
      const access = await accessOf({ ...scope, actor: { type: 'user', id: to } });
      const receiver = grantOf(access, 'conversation.view');
      const sender = await authorize(scope, 'staff.edit');
      const covers = [receiver, sender].every((grant) =>
        rows.every(
          ({ branchId }) => grant?.branches === 'all' || grant?.branches.includes(branchId),
        ),
      );
      if (!covers) throw new AppError('staff.wrong_receiver');
      const data = { ownerId: to, version: { increment: 1 } };
      const { count } = await (kind === 'channels'
        ? tx.channelConnection.updateMany({ where, data })
        : tx.conversation.updateMany({ where, data }));
      return count;
    },
  };
}
