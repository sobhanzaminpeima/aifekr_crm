import { PackagePlus } from 'lucide-react';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { SelectField, TextField } from '@/components/ui/text-field';
import { allows } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { formatMoney } from '@/lib/money';
import { categories, PAGE, products, taxRates } from '@/lib/shop/catalog';
import { shopSetting } from '@/lib/shop/setting';
import { formatNumber } from '@/lib/text/digits';
import { Blocked } from '../settings/blocked';
import { look } from '../settings/work';
import { categoryChoices, Head } from './parts';
import { ProductTable } from './product-table';
import { isProductStatus, PRODUCT_STATUS } from './status';

export default async function Products({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!isForPilot()) notFound();
  const query = await searchParams;
  const q = typeof query.q === 'string' ? query.q.slice(0, 200) : '';
  const status =
    typeof query.status === 'string' && isProductStatus(query.status) ? query.status : null;
  const categoryId = z.uuid().safeParse(query.category).data ?? null;
  const before = z.uuid().safeParse(query.before).data;
  const { why, found } = await look(async (scope, { access }) => ({
    business: scope.businessId,
    rows: await products(scope, { q, status, categoryId, before }),
    categories: await categories(scope),
    taxes: await taxRates(scope),
    lowStock: (await shopSetting(scope)).lowStock,
    edit: allows(access, 'product.edit'),
    price: allows(access, 'price.change'),
    bring:
      allows(access, 'data.import') &&
      allows(access, 'product.edit') &&
      allows(access, 'price.change') &&
      allows(access, 'stock.edit'),
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { rows, edit, price, bring, business } = found;
  const add = edit && price && (
    <ButtonLink variant="primary" href="/app/products/new">
      <PackagePlus aria-hidden />
      {t('shop.add')}
    </ButtonLink>
  );
  const isFiltered = q || status || categoryId || before;
  const choices = categoryChoices(found.categories);
  if (!rows.length && !isFiltered)
    return (
      <EmptyState
        level={1}
        title={t('shop.emptyTitle')}
        text={t('shop.emptyText')}
        action={
          <>
            {add}
            {bring && <ButtonLink href="/app/products/import">{t('shop.import.title')}</ButtonLink>}
          </>
        }
      />
    );
  return (
    <div className="grid min-w-0 max-w-5xl gap-6">
      <Head title={t('shop.products')}>
        {bring && <ButtonLink href="/app/products/import">{t('shop.import.title')}</ButtonLink>}
        {add}
      </Head>
      {rows[0] && (
        <p className="text-sm text-secondary">
          {t('shop.branch')} · {rows[0].branch.name}
        </p>
      )}
      <nav aria-label={t('shop.products')} className="flex flex-wrap gap-x-5 gap-y-1">
        {edit && <TextLink href="/app/products/categories">{t('shop.categories')}</TextLink>}
        {price && <TextLink href="/app/products/discounts">{t('shop.discounts')}</TextLink>}
      </nav>
      <form
        role="search"
        action="/app/products"
        className="grid items-end gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
      >
        <TextField name="q" defaultValue={q} label={t('shop.search')} maxLength={200} />
        {choices.length > 0 && (
          <SelectField
            name="category"
            label={t('shop.category')}
            defaultValue={categoryId ?? ''}
            options={[{ value: '', label: t('shop.all') }, ...choices]}
          />
        )}
        <SelectField
          name="status"
          label={t('shop.state')}
          defaultValue={status ?? ''}
          options={[
            { value: '', label: t('shop.notArchived') },
            ...PRODUCT_STATUS.map((value) => ({ value, label: t(`shop.status.${value}`) })),
          ]}
        />
        <Button type="submit">{t('shop.find')}</Button>
      </form>
      {rows.length ? (
        <ProductTable
          key={rows.map(({ id, version }) => id + version).join()}
          business={business}
          may={{ edit, price }}
          categories={choices}
          taxes={found.taxes.map(({ id, name }) => ({ value: id, label: name }))}
          rows={rows.map((row) => ({
            id: row.id,
            name: row.name,
            status: row.status,
            category: row.category,
            price:
              row.low === row.high
                ? formatMoney({ amount: row.low, currency: row.currency }, t)
                : t('shop.fromTo', {
                    low: formatMoney({ amount: row.low, currency: row.currency }, t),
                    high: formatMoney({ amount: row.high, currency: row.currency }, t),
                  }),
            stock: !row.trackStock
              ? t('shop.notCounted')
              : row.free === 0
                ? t('shop.soldOut')
                : formatNumber(row.free, t.locale),
            isLow: row.trackStock && row.free <= found.lowStock,
            missing:
              row.trackStock && row.free > 0 && row.missing > 0
                ? t('shop.missingKinds', { count: row.missing })
                : null,
          }))}
        />
      ) : (
        <EmptyState
          title={t('shop.noMatchTitle')}
          text={t('shop.noMatchText')}
          action={<ButtonLink href="/app/products">{t('shop.showAll')}</ButtonLink>}
        />
      )}
      {rows.length === PAGE && (
        <div>
          <ButtonLink
            href={{
              pathname: '/app/products',
              query: {
                q,
                status: status ?? '',
                category: categoryId ?? '',
                before: rows.at(-1)!.id,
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
