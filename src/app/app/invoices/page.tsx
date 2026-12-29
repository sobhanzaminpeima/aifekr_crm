import { FilePlus2 } from 'lucide-react';
import { notFound } from 'next/navigation';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { SelectField, TextField } from '@/components/ui/text-field';
import { MoneyText } from '@/components/ui/values';
import { allows } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { STATES } from '@/lib/invoices/balance';
import { todayOf } from '@/lib/invoices/common';
import { debts, invoices } from '@/lib/invoices/invoices';
import { Head } from '../products/parts';
import { Blocked } from '../settings/blocked';
import { look } from '../settings/work';
import { InvoiceList, MoneyNav, one, type Query } from './parts';

const FILTERS = [...STATES, 'credit'] as const;
const PAGE = 50;

export default async function Invoices({ searchParams }: { searchParams: Query }) {
  if (!isForPilot()) notFound();
  const query = await searchParams;
  const q = one(query.q);
  const state = FILTERS.find((name) => name === query.state) ?? null;
  const before = /^[\da-f-]{36}$/.test(one(query.before)) ? one(query.before) : undefined;
  const { why, found } = await look(async (scope, { access }) => ({
    access,
    rows: await invoices(scope, { q, state, before }),
    sums: await debts(scope),
    place: await todayOf(scope),
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { access, rows, sums, place } = found;
  const add = allows(access, 'invoice.edit') && (
    <ButtonLink variant="primary" href="/app/invoices/new">
      <FilePlus2 aria-hidden />
      {t('invoice.make')}
    </ButtonLink>
  );
  const isFiltered = q || state || before;
  const done = query.done === 'dropped' ? t('invoice.dropped') : null;
  const money = (amount: bigint) => <MoneyText value={{ amount, currency: sums.currency }} t={t} />;
  return (
    <div className="grid min-w-0 max-w-5xl gap-6">
      <Head title={t('invoice.title')} done={done}>
        {add}
      </Head>
      <MoneyNav now="invoices" access={access} t={t} />
      {!rows.length && !isFiltered ? (
        <EmptyState title={t('invoice.emptyTitle')} text={t('invoice.emptyText')} action={add} />
      ) : (
        <>
          <dl className="flex flex-wrap gap-x-10 gap-y-3">
            <div>
              <dt className="text-sm text-secondary">{t('invoice.debt')}</dt>
              <dd className="text-lg font-bold">{money(sums.open)}</dd>
              {sums.count > 0 && (
                <dd className="text-sm text-secondary">
                  {t('invoice.debtCount', { count: sums.count })}
                </dd>
              )}
            </div>
            {sums.late > 0 && (
              <div>
                <dt className="text-sm text-secondary">{t('invoice.late')}</dt>
                <dd className="text-lg font-bold text-danger">{money(sums.overdue)}</dd>
                <dd className="text-sm">
                  <TextLink
                    href="/app/invoices?state=overdue"
                    className="inline-flex min-h-control items-center"
                  >
                    {t('invoice.debtCount', { count: sums.late })}
                  </TextLink>
                </dd>
              </div>
            )}
          </dl>
          <form
            role="search"
            action="/app/invoices"
            className="grid items-end gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]"
          >
            <TextField name="q" defaultValue={q} label={t('invoice.search')} maxLength={200} />
            <SelectField
              name="state"
              label={t('invoice.state')}
              defaultValue={state ?? ''}
              options={[
                { value: '', label: t('invoice.all') },
                ...FILTERS.map((value) => ({ value, label: t(`invoice.states.${value}`) })),
              ]}
            />
            <Button type="submit">{t('invoice.find')}</Button>
          </form>
          {rows.length ? (
            <InvoiceList rows={rows} t={t} calendar={place.calendar} zone={place.zone} />
          ) : (
            <EmptyState
              title={t('invoice.noMatchTitle')}
              text={t('invoice.noMatchText')}
              action={<TextLink href="/app/invoices">{t('invoice.showAll')}</TextLink>}
            />
          )}
          {rows.length === PAGE && (
            <div>
              <ButtonLink
                href={{
                  pathname: '/app/invoices',
                  query: { q, state: state ?? '', before: rows.at(-1)!.id },
                }}
              >
                {t('invoice.more')}
              </ButtonLink>
            </div>
          )}
        </>
      )}
    </div>
  );
}
