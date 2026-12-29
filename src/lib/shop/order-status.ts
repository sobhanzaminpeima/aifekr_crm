import { z } from 'zod';
import { authorize } from '@/lib/access';
import { limitTo, onlyAllowed } from '@/lib/access/records';
import type { TenantScope } from '@/lib/db';
import { localDigits } from '@/lib/text/digits';
import { parcelState } from './carrier';
import { look } from './common';
import { receiptOrder, statusQuestion } from './inquiry';
import { wordsFor } from './notices';
import { statusOf } from './orders';

export const inquiryContext = z.strictObject({ conversationId: z.uuid(), messageId: z.uuid() });
export type InquiryContext = z.infer<typeof inquiryContext>;
export const statusReply = z.strictObject({
  body: z.string().min(1).max(4096),
  source: z.string(),
});

// No customer or order selector comes from a tool call, a staff form or the model.
// Re-read the last unanswered message even when redisplaying a previous suggestion.
export async function orderStatus(s: TenantScope, context: InquiryContext) {
  const { conversationId, messageId } = inquiryContext.parse(context);
  const { grant } = await look(s, 'order.view');
  const thread = onlyAllowed(
    await authorize(s, 'conversation.view'),
    await s.tx.conversation.findFirst({
      where: {
        id: conversationId,
        deletedAt: null,
        optedOut: false,
        humanOnly: false,
        state: { not: 'closed' },
        branch: { deletedAt: null },
        connection: { enabled: true, deletedAt: null },
      },
      select: { branchId: true, ownerId: true, connection: { select: { branchId: true } } },
    }),
  );
  onlyAllowed(await authorize(s, 'conversation.reply'), thread);
  if (thread.branchId !== thread.connection.branchId) return null;
  const message = await s.tx.inboxMessage.findFirst({
    where: {
      conversationId,
      deletedAt: null,
      OR: [{ direction: 'in' }, { direction: 'out', dedupe: { not: 'away' } }],
    },
    orderBy: { position: 'desc' },
    select: { id: true, content: true, direction: true },
  });
  if (message?.id !== messageId || message.direction !== 'in') return null;
  const data = z
    .strictObject({ type: z.literal('text'), body: z.string().max(300) })
    .safeParse(message.content).data;
  const query = data && statusQuestion(data.body);
  if (!query || query.number === 0) return null;

  // A name, address, contact match or checkout phone is never evidence of ownership.
  const { branchId } = thread;
  const id =
    query.number && (await receiptOrder(s, branchId, conversationId, messageId, query.number));
  const orders = await s.tx.order.findMany({
    where: {
      ...limitTo(grant),
      branchId,
      status: { not: 'draft' },
      ...(query.number !== undefined && { number: query.number }),
      ...(id ? { id, channel: 'store' } : { conversationId }),
    },
    take: 2,
    select: {
      number: true,
      status: true,
      shipmentCode: true,
      rowsParcel_order: { select: { state: true } },
    },
  });
  // Ask a person when the buyer has several orders. Never guess from timestamps or ids.
  const [order, another] = orders;
  if (!order || another) return null;
  const { t } = await wordsFor(s);
  const status = statusOf(order);
  const parcel = order.rowsParcel_order[0];
  const detail =
    parcel && (status === 'sent' || status === 'confirmed')
      ? t(`shop.freight.${parcelState.parse(parcel.state)}`)
      : t(`shopBot.status.${status}`);
  const body = [
    t('shopBot.orderTitle', { number: localDigits(order.number, t.locale), status: detail }),
    status === 'sent' &&
      order.shipmentCode &&
      t('shopBot.notice.shipment', { code: order.shipmentCode }),
  ]
    .filter(Boolean)
    .join('\n');
  return statusReply.parse({ body, source: t('agents.orderSource') });
}
