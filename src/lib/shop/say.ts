import { databaseNow, type TenantScope } from '@/lib/db';
import type { Outgoing } from '@/lib/channels';

export type Say = Outgoing['content'];
/** How the messages of the shop are known in the inbox: written by the program, not by a colleague. */
export const SHOP_KEY = 'shop:';

/**
 * Puts messages of the shop into a conversation, to be sent in this order. The caller holds the lock
 * of the business, as everybody who writes into a conversation does. The same key is said once.
 */
export async function say(
  { tx, businessId }: TenantScope,
  conversationId: string,
  contents: readonly Say[],
  key: string,
): Promise<boolean> {
  const thread = await tx.conversation.findFirst({
    where: { id: conversationId, deletedAt: null, connection: { enabled: true, deletedAt: null } },
    select: { nextPosition: true, optedOut: true },
  });
  if (!thread || thread.optedOut || contents.length === 0) return false;
  const now = await databaseNow(tx);
  const { count } = await tx.inboxMessage.createMany({
    data: contents.map((content, index) => ({
      businessId,
      conversationId,
      position: thread.nextPosition + index,
      direction: 'out',
      dedupe: `${SHOP_KEY}${key}:${index}`,
      content,
      status: 'queued',
      nextAttemptAt: now,
    })),
    skipDuplicates: true,
  });
  if (count === 0) return false;
  await tx.conversation.updateMany({
    where: { id: conversationId },
    data: { nextPosition: { increment: contents.length }, version: { increment: 1 } },
  });
  return true;
}
