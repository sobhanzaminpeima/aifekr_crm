import { TextLink } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table } from '@/components/ui/table';
import { DateText, MoneyText } from '@/components/ui/values';
import type { Translate } from '@/lib/i18n/translate';
import type { orders } from '@/lib/shop/orders';
import { OrderStep } from './status';

type Row = Awaited<ReturnType<typeof orders>>[number];

/** Orders of all channels, the newest first. Also on the page of a customer, without the name. */
export function OrderList({
  rows,
  zone,
  t,
  withName = true,
}: {
  rows: Row[];
  zone: string;
  t: Translate;
  withName?: boolean;
}) {
  return (
    <Table
      caption={t('shop.orders.title')}
      rows={rows}
      rowKey={({ id }) => id}
      columns={[
        {
          key: 'number',
          header: t('shop.orders.number'),
          cell: ({ id, number }) => (
            <TextLink
              href={'/app/orders/' + id}
              className="-my-2 inline-flex min-h-control items-center py-2 @xl:my-0 @xl:min-h-8 @xl:py-0"
            >
              {t('shop.orders.one', { number })}
            </TextLink>
          ),
        },
        ...(withName
          ? [{ key: 'who', header: t('shop.orders.who'), cell: ({ name }: Row) => name }]
          : []),
        {
          key: 'step',
          header: t('shop.orders.step'),
          cell: ({ status, paid, refunded }) =>
            status === 'cancelled' && paid > refunded ? (
              <Badge tone="danger">{t('shop.orders.status.refund')}</Badge>
            ) : (
              <OrderStep status={status} t={t} />
            ),
        },
        {
          key: 'channel',
          header: t('shop.orders.channel'),
          wideOnly: true,
          cell: ({ channel }) => t(`shop.orders.channels.${channel}`),
        },
        {
          key: 'at',
          header: t('shop.orders.at'),
          cell: ({ createdAt }) => <DateText value={createdAt} zone={zone} t={t} withTime />,
        },
        {
          key: 'total',
          header: t('shop.orders.total'),
          numeric: true,
          cell: ({ total, currency }) => <MoneyText value={{ amount: total, currency }} t={t} />,
        },
      ]}
    />
  );
}
