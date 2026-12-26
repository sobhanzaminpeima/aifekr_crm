import { zoneOf } from '@/lib/pilot/journeys';
import { reply } from '@/lib/channels/delivery';
import { FOLLOW_KEY } from '@/lib/channels/follow';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { capOpens, quietOver } from './policy';
import { settingsOf } from './settings';

/** When this chat may hear from us unasked again. null: now. */
export async function chatOpens(s: TenantScope, conversationId: string): Promise<Date | null> {
  const { perWeek } = await settingsOf(s, 'followup');
  const now = await databaseNow(s.tx);
  const sent = await s.tx.inboxMessage.findMany({
    where: {
      conversationId,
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
  // Whoever takes back a consent takes it back for all of this.
  const consent = await s.tx.channelConsent.findFirst({
    where: { conversationId, deletedAt: null },
    orderBy: { id: 'desc' },
    select: { status: true },
  });
  if (consent?.status === 'withdrawn') throw new AppError('outreach.consent');
  if (await chatOpens(s, conversationId)) throw new AppError('outreach.often');
  const { zone } = await zoneOf(s);
  const at = quietOver(await databaseNow(s.tx), await settingsOf(s, 'followup'), zone);
  return reply(s, { conversationId, body, nonce: key }, { isUnasked: true, at });
}
