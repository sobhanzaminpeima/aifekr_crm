import { zoneOf } from '@/lib/pilot/journeys';
import { reply } from '@/lib/channels/delivery';
import { lockBusiness } from '@/lib/business/lock';
import { chatsOfCustomer, FOLLOW_KEY, refusesUnasked } from '@/lib/channels/follow';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { capOpens, quietOver } from './policy';
import { settingsOf } from './settings';

/** When this customer may hear from us unasked again, in whatever chat. null: now. */
export async function chatOpens(s: TenantScope, conversationId: string): Promise<Date | null> {
  const { perWeek } = await settingsOf(s, 'followup');
  const now = await databaseNow(s.tx);
  const chats = await chatsOfCustomer(s, conversationId);
  const sent = await s.tx.inboxMessage.findMany({
    where: {
      conversationId: { in: chats.map(({ id }) => id) },
      direction: 'out',
      dedupe: { startsWith: FOLLOW_KEY },
      status: { not: 'cancelled' },
      createdAt: { gt: new Date(now.getTime() - 7 * 86_400_000) },
    },
    select: { createdAt: true },
  });
  return capOpens(
    sent.map(({ createdAt }) => createdAt),
    now,
    perWeek,
  );
}

/** A message that the customer did not ask for, after a person has said yes to it. */
export async function sendUnasked(
  s: TenantScope,
  { conversationId, body, key }: { conversationId: string; body: string; key: string },
): Promise<string> {
  // One after the other, or two at the same moment would both still see room for one.
  await lockBusiness(s);
  if (await refusesUnasked(s, conversationId)) throw new AppError('outreach.consent');
  if (await chatOpens(s, conversationId)) throw new AppError('outreach.often');
  const { zone } = await zoneOf(s);
  const at = quietOver(await databaseNow(s.tx), await settingsOf(s, 'followup'), zone);
  return reply(s, { conversationId, body, nonce: key }, { isUnasked: true, at });
}
