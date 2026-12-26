import type { ReactNode } from 'react';
import { cx } from '@/components/ui/cx';
import { MoneyText } from '@/components/ui/values';
import type { Translate } from '@/lib/i18n/translate';
import type { orderById } from '@/lib/shop/orders';

export type OrderDetails = Awaited<ReturnType<typeof orderById>>;

const Line = ({
  label,
  children,
  strong,
}: {
  label: string;
  children: ReactNode;
  strong?: boolean;
}) => (
  <div
    className={cx(
      'flex justify-between gap-4 px-3',
      strong && 'border-t border-field-border pt-2 text-md font-bold',
    )}
  >
    <dt>{label}</dt>
    <dd className="text-end">{children}</dd>
  </div>
);

/** From the goods to what is still open. On the page and on paper. */
export function Totals({
  order,
  t,
  paper,
}: {
  order: OrderDetails;
  t: Translate;
  paper?: boolean;
}) {
  const { currency, rule } = order;
  const money = (amount: bigint) => <MoneyText value={{ amount, currency }} t={t} />;
  const added = order.lines.reduce((sum, one) => (one.taxIncluded ? sum : sum + one.tax), 0n);
  const inside = order.taxTotal - added;
  const open = order.total - order.paid;
  return (
    <dl className="grid gap-2">
      <Line label={t('shop.orders.subtotal')}>{money(order.subtotal)}</Line>
      {order.discountTotal > 0n && (
        <Line
          label={
            rule?.title
              ? t('shop.orders.discountNamed', { title: rule.title })
              : t('shop.orders.byHand')
          }
        >
          {money(-order.discountTotal)}
        </Line>
      )}
      {added > 0n && <Line label={t('shop.orders.tax')}>{money(added)}</Line>}
      <Line label={t('shop.orders.shipping')}>
        {order.shipping === 0n ? t('shop.orders.free') : money(order.shipping)}
      </Line>
      <Line label={t('shop.orders.pay')} strong>
        {money(order.total)}
      </Line>
      {inside > 0n && <Line label={t('shop.orders.taxInside')}>{money(inside)}</Line>}
      {order.paid > 0n && <Line label={t('shop.orders.paid')}>{money(order.paid)}</Line>}
      {order.refunded > 0n && !paper && (
        <Line label={t('shop.orders.refunded')}>{money(order.refunded)}</Line>
      )}
      {order.paid > 0n && open > 0n && order.status !== 'cancelled' && (
        <Line label={t('shop.orders.open')}>{money(open)}</Line>
      )}
    </dl>
  );
}
