import { notFound } from 'next/navigation';
import { z } from 'zod';
import { PrintButton } from '@/components/shell/print-button';
import { DateText, Ltr, MoneyText, NumberText } from '@/components/ui/values';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { orderById } from '@/lib/shop/orders';
import { zoneFor } from '../../../deals/work';
import { Head } from '../../../products/parts';
import { Blocked } from '../../../settings/blocked';
import { look } from '../../../settings/work';
import { Totals } from '../parts';

/** For the parcel and for the buyer. Not an invoice for the tax office, and it says so. */
export default async function OrderSlip({ params }: { params: Promise<{ id: string }> }) {
  if (!isForPilot()) notFound();
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const { why, found } = await look(async (scope) => {
    try {
      const order = await orderById(scope, id);
      const business = await scope.tx.business.findUniqueOrThrow({
        where: { id: scope.businessId },
        select: { name: true },
      });
      return { order, shop: business.name, zone: await zoneFor(scope) };
    } catch (error) {
      if (error instanceof AppError && error.code === 'not_found') return null;
      throw error;
    }
  });
  if (why) return <Blocked why={why} />;
  if (!found) notFound();
  const t = await getT();
  const { order, shop, zone } = found;
  const { currency } = order;
  const title = t('shop.orders.one', { number: order.number });
  const cell = 'border-b border-border px-2 py-2';
  return (
    <div className="grid max-w-3xl gap-6">
      <div className="grid gap-4 print:hidden">
        <Head
          title={t('shop.orders.slip')}
          back={{ href: '/app/orders/' + order.id, label: title }}
        >
          <PrintButton>{t('shop.labels.print')}</PrintButton>
        </Head>
      </div>
      <article
        data-theme="light"
        className="grid gap-6 rounded-lg border border-border bg-surface-1 p-6 text-sm text-primary print:border-0 print:p-0"
      >
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-lg font-bold wrap-anywhere">{shop}</p>
            <h2 className="text-md font-medium">{title}</h2>
          </div>
          <div className="grid gap-1 text-end">
            <p>
              <DateText value={order.createdAt} zone={zone} t={t} />
            </p>
            <p>
              {t('shop.orders.tracking')}: <Ltr>{order.trackingCode}</Ltr>
            </p>
          </div>
        </header>
        <section className="grid gap-1 rounded-md border border-border p-4">
          <h3 className="text-xs text-secondary">{t('shop.orders.delivery')}</h3>
          <p className="font-medium wrap-anywhere">{order.name}</p>
          {order.phone && (
            <p>
              <Ltr>{order.phone}</Ltr>
            </p>
          )}
          {order.address && <p className="whitespace-pre-line wrap-anywhere">{order.address}</p>}
          {order.postalCode && (
            <p>
              {t('shop.orders.postalCode')}: <Ltr>{order.postalCode}</Ltr>
            </p>
          )}
          {!order.may.seesContact && (
            <p className="text-secondary print:hidden">{t('shop.orders.hidden')}</p>
          )}
          {order.note && (
            <p className="whitespace-pre-line wrap-anywhere">
              {t('shop.orders.note')}: {order.note}
            </p>
          )}
        </section>
        <table className="w-full">
          <thead>
            <tr className="text-secondary">
              <th className={cell + ' text-start font-medium'}>{t('shop.orders.what')}</th>
              <th className={cell + ' whitespace-nowrap text-end font-medium'}>
                {t('shop.orders.count')}
              </th>
              <th
                className={
                  cell + ' whitespace-nowrap text-end font-medium max-sm:hidden print:table-cell'
                }
              >
                {t('shop.orders.unit')}
              </th>
              <th className={cell + ' whitespace-nowrap text-end font-medium'}>
                {t('shop.orders.sum')}
              </th>
            </tr>
          </thead>
          <tbody>
            {order.lines.map((line) => (
              <tr key={line.id}>
                <td className={cell + ' wrap-anywhere'}>
                  {line.title}
                  <span className="block text-xs text-secondary">
                    <Ltr>{line.sku}</Ltr>
                  </span>
                </td>
                <td className={cell + ' whitespace-nowrap text-end'}>
                  <NumberText value={line.quantity} t={t} />
                </td>
                <td className={cell + ' whitespace-nowrap text-end max-sm:hidden print:table-cell'}>
                  <MoneyText value={{ amount: line.unitPrice, currency }} t={t} />
                </td>
                <td className={cell + ' whitespace-nowrap text-end'}>
                  <MoneyText
                    value={{ amount: line.unitPrice * BigInt(line.quantity), currency }}
                    t={t}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="ms-auto w-full max-w-sm">
          <Totals order={order} t={t} paper />
        </div>
        <p className="text-xs text-secondary">{t('shop.orders.slipNote')}</p>
      </article>
    </div>
  );
}
