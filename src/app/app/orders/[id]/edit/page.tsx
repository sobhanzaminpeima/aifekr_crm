import { notFound } from 'next/navigation';
import { z } from 'zod';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { formatAmount } from '@/lib/money';
import { products } from '@/lib/shop/catalog';
import { orderById } from '@/lib/shop/orders';
import { shippingFor, shopSetting } from '@/lib/shop/setting';
import { zoneChoices, routeOf } from '@/lib/shop/shipping';
import { formatNumber } from '@/lib/text/digits';
import { Head } from '../../../products/parts';
import { Blocked } from '../../../settings/blocked';
import { look } from '../../../settings/work';
import { handHint } from '../../limit';
import { DraftForm } from './form';

/** The goods and the discount of a draft. */
export default async function EditDraft({ params }: { params: Promise<{ id: string }> }) {
  if (!isForPilot()) notFound();
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const { why, found } = await look(async (scope, { access }) => {
    try {
      const order = await orderById(scope, id);
      if (order.status !== 'draft' || !order.may.edit) return null;
      return {
        order,
        access,
        setting: await shopSetting(scope),
        business: scope.businessId,
        zones: await zoneChoices(scope, order.branchId),
        goods: await products(scope, { status: 'active' }),
      };
    } catch (error) {
      if (error instanceof AppError && error.code === 'not_found') return null;
      throw error;
    }
  });
  if (why) return <Blocked why={why} />;
  if (!found) notFound();
  const t = await getT();
  const { order, setting, goods } = found;
  const { rule, currency } = order;
  const byHand = rule && !rule.id ? rule : null;
  const usual = shippingFor(order.subtotal, setting) === order.shipping;
  return (
    <div className="grid min-w-0 max-w-4xl gap-8">
      <Head
        title={t('shop.orders.change')}
        back={{
          href: '/app/orders/' + order.id,
          label: t('shop.orders.one', { number: order.number }),
        }}
      />
      {order.pricesAgreed && (
        <p className="rounded-md bg-warning-soft px-4 py-3">{t('invoice.pricesAgreed')}</p>
      )}
      <DraftForm
        id={order.id}
        version={order.version}
        branchId={order.branchId}
        business={found.business}
        currency={currency}
        zones={found.zones}
        goods={goods.slice(0, 12).map(({ id: productId, name }) => ({ id: productId, name }))}
        handHint={handHint(found.access, setting.handLimit, t)}
        initial={{
          lines: order.lines.map(({ variantId, title, quantity }) => ({
            variantId,
            title,
            quantity,
          })),
          code: rule?.code ?? '',
          hand: byHand && {
            kind: byHand.kind,
            value:
              byHand.kind === 'amount'
                ? formatAmount({ amount: byHand.value, currency }, t.locale)
                : formatNumber(Number(byHand.value) / 100, t.locale),
          },
          route: routeOf(order),
          shipping:
            usual || routeOf(order) !== 'shipping'
              ? ''
              : formatAmount({ amount: order.shipping, currency }, t.locale),
        }}
      />
    </div>
  );
}
