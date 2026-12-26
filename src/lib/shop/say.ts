import { databaseNow, type TenantScope } from '@/lib/db';
import type { Outgoing } from '@/lib/channels';

/** Telegram takes 4,096 signs in one message. No half of a sign stays at the end. */
export const clip = (text: string, most: number): string =>
  text.length <= most ? text : text.slice(0, most - 1).replace(/[\uD800-\uDBFF]$/, '') + '…';

export type Say = Outgoing['content'];
/**
 * How an answer of the shop is known in the inbox: written by the program, so it is not sent when a
 * person has taken over the conversation. News of an order is not an answer, and always arrives.
 */
export const SHOP_KEY = 'shop:';
export const ORDER_KEY = 'order:';

/**
 * Puts messages of the shop into a conversation, to be sent in this order. The caller holds the lock
 * of the business, as everybody who writes into a conversation does. The same key is said once; it
 * begins with one of the two words above.
 */
export async function say(
  { tx, businessId }: TenantScope,
  conversationId: string,
  contents: readonly Say[],
  key: `${typeof SHOP_KEY | typeof ORDER_KEY}${string}`,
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
      dedupe: `${key}:${index}`,
      content: content.body ? { ...content, body: clip(content.body, 4096) } : content,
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
