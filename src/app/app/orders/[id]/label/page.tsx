import { notFound } from 'next/navigation';
import { z } from 'zod';
import { PrintButton } from '@/components/shell/print-button';
import { Ltr } from '@/components/ui/values';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { parcelLabel } from '@/lib/shop/parcels';
import { Head } from '../../../products/parts';
import { Blocked } from '../../../settings/blocked';
import { look } from '../../../settings/work';

export default async function Label({ params }: { params: Promise<{ id: string }> }) {
  if (!isForPilot()) notFound();
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const { why, found } = await look(async (scope) => {
    try {
      return await parcelLabel(scope, id);
    } catch (error) {
      if (error instanceof AppError && error.code === 'not_found') return null;
      throw error;
    }
  });
  if (why) return <Blocked why={why} />;
  if (!found) notFound();
  const t = await getT();
  const { order, carrier, code, width, path } = found;
  const title = t('shop.orders.one', { number: order.number });
  return (
    <div className="grid min-w-0 gap-6">
      <div className="grid gap-4 print:hidden">
        <Head
          title={t('shop.freight.label')}
          back={{ href: '/app/orders/' + order.id, label: title }}
        >
          <PrintButton>{t('shop.freight.print')}</PrintButton>
        </Head>
      </div>
      <article
        data-theme="light"
        className="grid w-full max-w-[105mm] break-inside-avoid gap-4 rounded-md border border-field-border bg-surface-1 p-5 text-primary wrap-anywhere"
      >
        <div className="flex flex-wrap justify-between gap-2 border-b border-border pb-2">
          <strong>{title}</strong>
          <span>{order.branch.name}</span>
        </div>
        <div className="grid gap-1">
          <span className="text-sm text-secondary">{t('shop.freight.recipient')}</span>
          <strong className="text-lg">{order.name}</strong>
          <p className="whitespace-pre-line">{order.address || t('shop.orders.noAddress')}</p>
          {order.postalCode && (
            <p>
              {t('shop.orders.postalCode')} · <Ltr>{order.postalCode}</Ltr>
            </p>
          )}
          {order.phone && (
            <p>
              <Ltr>{order.phone}</Ltr>
            </p>
          )}
        </div>
        <div className="grid justify-items-center gap-1 border-t border-border pt-4">
          <svg
            viewBox={`0 0 ${width} 1`}
            preserveAspectRatio="none"
            shapeRendering="crispEdges"
            role="img"
            aria-label={code}
            className="h-[17mm] w-full"
          >
            <path d={path} fill="black" />
          </svg>
          <Ltr>{code}</Ltr>
          <p className="text-sm">
            {t(carrier === 'test' ? 'shop.freight.testHint' : 'shop.freight.localHint')}
          </p>
        </div>
      </article>
    </div>
  );
}
