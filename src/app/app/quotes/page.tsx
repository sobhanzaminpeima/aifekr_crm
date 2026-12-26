import { FilePlus2 } from 'lucide-react';
import { notFound } from 'next/navigation';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { SelectField, TextField } from '@/components/ui/text-field';
import { allows } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { todayOf } from '@/lib/invoices/common';
import { quotes, QUOTE_STATES } from '@/lib/invoices/quotes';
import { one, type Query } from '../invoices/parts';
import { Head } from '../products/parts';
import { Blocked } from '../settings/blocked';
import { look } from '../settings/work';
import { QuoteList } from './state';

const PAGE = 50;
export default async function Quotes({ searchParams }: { searchParams: Query }) {
  if (!isForPilot()) notFound();
  const query = await searchParams;
  const q = one(query.q);
  const state = QUOTE_STATES.find((name) => name === query.state) ?? null;
  const before = Number(query.before) || undefined;
  const { why, found } = await look(async (scope, { access }) => ({
    rows: await quotes(scope, { q, state, before }),
    calendar: (await todayOf(scope)).calendar,
    mayEdit: allows(access, 'quote.edit'),
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { rows, calendar, mayEdit } = found;
  const add = mayEdit && (
    <ButtonLink variant="primary" href="/app/quotes/new">
      <FilePlus2 aria-hidden />
      {t('invoice.quote.make')}
    </ButtonLink>
  );
  const isFiltered = q || state || before;
  if (!rows.length && !isFiltered)
    return (
      <EmptyState
        level={1}
        title={t('invoice.quote.emptyTitle')}
        text={t('invoice.quote.emptyText')}
        action={add}
      />
    );
  return (
    <div className="grid min-w-0 max-w-5xl gap-6">
      <Head title={t('invoice.quote.title')}>
        {mayEdit && (
          <ButtonLink href="/app/quotes/templates">{t('invoice.quote.templates')}</ButtonLink>
        )}
        {add}
      </Head>
      <form
        role="search"
        action="/app/quotes"
        className="grid items-end gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]"
      >
        <TextField name="q" defaultValue={q} label={t('invoice.search')} maxLength={200} />
        <SelectField
          name="state"
          label={t('invoice.state')}
          defaultValue={state ?? ''}
          options={[
            { value: '', label: t('invoice.all') },
            ...QUOTE_STATES.map((value) => ({
              value,
              label: t(`invoice.quote.states.${value}`),
            })),
          ]}
        />
        <Button type="submit">{t('invoice.find')}</Button>
      </form>
      {rows.length ? (
        <QuoteList rows={rows} t={t} calendar={calendar} />
      ) : (
        <EmptyState
          title={t('invoice.noMatchTitle')}
          text={t('invoice.noMatchText')}
          action={<TextLink href="/app/quotes">{t('invoice.showAll')}</TextLink>}
        />
      )}
      {rows.length === PAGE && (
        <div>
          <ButtonLink
            href={{
              pathname: '/app/quotes',
              query: { q, state: state ?? '', before: rows.at(-1)!.number },
            }}
          >
            {t('invoice.more')}
          </ButtonLink>
        </div>
      )}
    </div>
  );
}
