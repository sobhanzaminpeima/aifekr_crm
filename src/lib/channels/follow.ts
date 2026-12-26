import type { TenantScope } from '@/lib/db';

/** How a message that nobody asked for is known in the inbox. */
export const FOLLOW_KEY = 'follow:';
/** The approval slip that it came from. */
export const slipOf = (dedupe: string): string | null =>
  dedupe.startsWith(FOLLOW_KEY) ? dedupe.slice(FOLLOW_KEY.length) : null;

/** Every chat of the customer behind this one, on all channels and from merged records too. */
export async function chatsOfCustomer(
  { tx }: TenantScope,
  conversationId: string,
): Promise<{ id: string; optedOut: boolean; lastInbound: Date | null }[]> {
  const select = { id: true, optedOut: true, lastInbound: true } as const;
  const chat = await tx.conversation.findFirst({
    where: { id: conversationId },
    select: { ...select, contact: { select: { id: true, mergedIntoId: true } } },
  });
  if (!chat) return [];
  const { contact, ...own } = chat;
  if (!contact) return [own];
  const root = contact.mergedIntoId ?? contact.id;
  return tx.conversation.findMany({
    where: { contact: { is: { OR: [{ id: root }, { mergedIntoId: root }] } } },
    select,
  });
}

/** They said "stop", or took a consent back, in any of their chats. */
export async function refusesUnasked(s: TenantScope, conversationId: string): Promise<boolean> {
  const chats = await chatsOfCustomer(s, conversationId);
  if (chats.some(({ optedOut }) => optedOut)) return true;
  const said = await s.tx.channelConsent.findMany({
    where: { conversationId: { in: chats.map(({ id }) => id) }, deletedAt: null },
    orderBy: { id: 'desc' },
    distinct: ['conversationId'],
    select: { status: true },
  });
  return said.some(({ status }) => status === 'withdrawn');
}
