import { PackagePlus } from 'lucide-react';
import { notFound } from 'next/navigation';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { SelectField, TextField } from '@/components/ui/text-field';
import { allows } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { CHANNELS, orders, STATUSES } from '@/lib/shop/orders';
import { zoneFor } from '../deals/work';
import { Head } from '../products/parts';
import { Blocked } from '../settings/blocked';
import { look } from '../settings/work';
import { OrderList } from './list';

const FILTERS = [...STATUSES, 'refund'] as const;
const PAGE = 50;

export default async function Orders({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!isForPilot()) notFound();
  const query = await searchParams;
  const q = typeof query.q === 'string' ? query.q.slice(0, 200) : '';
  const status = FILTERS.find((one) => one === query.status) ?? null;
  const channel = CHANNELS.find((one) => one === query.channel) ?? null;
  const before = Number(query.before) || undefined;
  const { why, found } = await look(async (scope, { access }) => ({
    rows: await orders(scope, { q, status, channel, before }),
    zone: await zoneFor(scope),
    make: allows(access, 'order.edit') && allows(access, 'customer.view'),
    report: allows(access, 'report.sales'),
    store: allows(access, 'business.edit'),
    zones: allows(access, 'price.change'),
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { rows, zone, make, report } = found;
  const add = make && (
    <ButtonLink variant="primary" href="/app/orders/new">
      <PackagePlus aria-hidden />
      {t('shop.orders.make')}
    </ButtonLink>
  );
  const shipping = (
    <>
      {' '}
      {found.store && (
        <ButtonLink href="/app/orders/store">{t('shop.orders.channels.store')}</ButtonLink>
      )}{' '}
      {found.zones && (
        <ButtonLink href="/app/orders/shipping">{t('shop.freight.zones')}</ButtonLink>
      )}
    </>
  );
  const isFiltered = q || status || channel || before;
  if (!rows.length && !isFiltered)
    return (
      <EmptyState
        level={1}
        title={t('shop.orders.emptyTitle')}
        text={t('shop.orders.emptyText')}
        action={
          <div className="flex flex-wrap gap-3">
            {add}
            {shipping}
          </div>
        }
      />
    );
  return (
    <div className="grid min-w-0 max-w-5xl gap-6">
      <Head title={t('shop.orders.title')}>
        {shipping}
        {report && <ButtonLink href="/app/orders/report">{t('shop.orders.export')}</ButtonLink>}
        {add}
      </Head>
      {rows.length === 1 && !isFiltered && rows[0]!.status !== 'draft' && (
        <p className="rounded-md bg-success-soft px-4 py-3 text-success">
          {t('shop.orders.first')}
        </p>
      )}
      <form
        role="search"
        action="/app/orders"
        className="grid items-end gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
      >
        <TextField name="q" defaultValue={q} label={t('shop.orders.search')} maxLength={200} />
        <SelectField
          name="status"
          label={t('shop.orders.step')}
          defaultValue={status ?? ''}
          options={[
            { value: '', label: t('shop.all') },
            ...FILTERS.map((value) => ({ value, label: t(`shop.orders.status.${value}`) })),
          ]}
        />
        <SelectField
          name="channel"
          label={t('shop.orders.channel')}
          defaultValue={channel ?? ''}
          options={[
            { value: '', label: t('shop.all') },
            ...CHANNELS.map((value) => ({ value, label: t(`shop.orders.channels.${value}`) })),
          ]}
        />
        <Button type="submit">{t('shop.find')}</Button>
      </form>
      {rows.length ? (
        <OrderList rows={rows} zone={zone} t={t} />
      ) : (
        <EmptyState
          title={t('shop.orders.noMatchTitle')}
          text={t('shop.orders.noMatchText')}
          action={<TextLink href="/app/orders">{t('shop.showAll')}</TextLink>}
        />
      )}
      {rows.length === PAGE && (
        <div>
          <ButtonLink
            href={{
              pathname: '/app/orders',
              query: {
                q,
                status: status ?? '',
                channel: channel ?? '',
                before: rows.at(-1)!.number,
              },
            }}
          >
            {t('shop.more')}
          </ButtonLink>
        </div>
      )}
    </div>
  );
}
