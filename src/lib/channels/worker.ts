import { decrypt } from '@/lib/crypto';
import type { Database } from '@/lib/db';
import { adapter, type Transport } from '.';
import { telegramTransport, type TelegramCall } from './telegram';
import { claim, settle } from './delivery';

export type Providers = { telegram?: TelegramCall; email?: Transport; sms?: Transport };
/** Never hold a database transaction open across a provider call. */
export async function deliverNext(
  db: Pick<Database, 'withTenant'>,
  businessId: string,
  conversationId: string,
  providers: Providers,
) {
  const ctx = { businessId, actor: { type: 'system' as const, id: conversationId } };
  const next = await db.withTenant(ctx, async (s) => {
    const row = await s.tx.conversation.findFirst({
      where: {
        id: conversationId,
        deletedAt: null,
        connection: { enabled: true, deletedAt: null },
      },
      select: {
        connection: { select: { id: true, medium: true, tokenBox: true, secretHash: true } },
      },
    });
    if (!row) return null;
    const { medium, tokenBox, id, secretHash } = row.connection;
    let deliver: Transport | undefined;
    if (medium === 'telegram' && providers.telegram && tokenBox)
      deliver = telegramTransport(await decrypt(s, 'channel:' + id, tokenBox), providers.telegram);
    else if (medium === 'email') deliver = providers.email;
    else if (medium === 'sms') deliver = providers.sms;
    if (!deliver) return null;
    const channel = adapter({
      secretHash,
      deliver,
      capabilities: {
        formats: medium === 'telegram' ? ['text', 'photo', 'file', 'voice', 'buttons'] : ['text'],
        automation: true,
        replyWindowMs: null,
      },
    });
    const job = await claim(s, conversationId, channel);
    return job ? { job, channel } : null;
  });
  if (!next) return false;
  const { message, policy, now, version } = next.job;
  const result = await next.channel.send(message, policy, now);
  return db.withTenant(ctx, (s) => settle(s, conversationId, message.id, version, result));
}
