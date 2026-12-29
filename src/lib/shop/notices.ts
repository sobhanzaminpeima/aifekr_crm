import type { TenantScope } from '@/lib/db';
import { translator } from '@/lib/i18n/translator';
import { formatMoney } from '@/lib/money';
import { localDigits } from '@/lib/text/digits';
import { currencyOf } from './common';
import type { Row } from './orders';
import { ORDER_KEY, say } from './say';

export type Notice =
  'paid' | 'checking' | 'confirmed' | 'sent' | 'cancelled' | 'expired' | 'returned' | 'late';

/** The language of a shop towards its buyers. */
export async function wordsFor({ tx, businessId }: TenantScope) {
  const { region, name } = await tx.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { region: true, name: true },
  });
  return { t: translator(region === 'iran' ? 'fa' : 'en'), shop: name, region };
}

/**
 * Tells the buyer in the chat where the order began. Orders without a chat have nobody to tell here.
 * The caller holds the lock of the business.
 */
export async function tellBuyer(scope: TenantScope, order: Row, notice: Notice): Promise<void> {
  if (!order.conversationId) return;
  const { t } = await wordsFor(scope);
  const number = localDigits(order.number, t.locale);
  const total = formatMoney({ amount: order.total, currency: currencyOf(order.currency) }, t);
  const body = [
    notice === 'late'
      ? t('shopBot.notice.late', { number, total })
      : t(`shopBot.notice.${notice}`, { number }),
    notice === 'sent' && order.shipmentCode
      ? t('shopBot.notice.shipment', { code: order.shipmentCode })
      : '',
    notice === 'paid' || notice === 'confirmed'
      ? t('shopBot.tracking', { code: order.trackingCode })
      : '',
  ]
    .filter(Boolean)
    .join('\n');
  await say(
    scope,
    order.conversationId,
    [
      {
        type: 'buttons',
        body,
        buttons: [
          { text: t('shopBot.seeOrder'), value: `s:order:${order.id}` },
          { text: t('shopBot.menu'), value: 's:menu' },
        ],
      },
    ],
    `${ORDER_KEY}${order.id}:${notice}:${order.version}`,
  );
}
