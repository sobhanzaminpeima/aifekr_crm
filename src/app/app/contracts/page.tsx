import { FilePlus2 } from 'lucide-react';
import { notFound } from 'next/navigation';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { Table } from '@/components/ui/table';
import { SelectField, TextField } from '@/components/ui/text-field';
import { allows } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { todayOf } from '@/lib/invoices/common';
import { contracts, CONTRACT_STATUSES } from '@/lib/invoices/contracts';
import { DayText, one, type Query } from '../invoices/parts';
import { Head } from '../products/parts';
import { Blocked } from '../settings/blocked';
import { look } from '../settings/work';
import { ContractBadge } from './state';

export default async function Contracts({ searchParams }: { searchParams: Query }) {
  if (!isForPilot()) notFound();
  const query = await searchParams;
  const q = one(query.q);
  const status = CONTRACT_STATUSES.find((name) => name === query.status) ?? null;
  const { why, found } = await look(async (scope, { access }) => ({
    rows: await contracts(scope, { q, status }),
    calendar: (await todayOf(scope)).calendar,
    mayEdit: allows(access, 'contract.edit'),
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { rows, calendar, mayEdit } = found;
  const add = mayEdit && (
    <ButtonLink variant="primary" href="/app/contracts/new">
      <FilePlus2 aria-hidden />
      {t('invoice.contract.make')}
    </ButtonLink>
  );
  if (!rows.length && !q && !status)
    return (
      <EmptyState
        level={1}
        title={t('invoice.contract.emptyTitle')}
        text={t('invoice.contract.emptyText')}
        action={add}
      />
    );
  return (
    <div className="grid min-w-0 max-w-5xl gap-6">
      <Head title={t('invoice.contract.title')}>
        {mayEdit && (
          <ButtonLink href="/app/contracts/templates">{t('invoice.contract.templates')}</ButtonLink>
        )}
        {add}
      </Head>
      <form
        role="search"
        action="/app/contracts"
        className="grid items-end gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]"
      >
        <TextField name="q" defaultValue={q} label={t('invoice.search')} maxLength={200} />
        <SelectField
          name="status"
          label={t('invoice.state')}
          defaultValue={status ?? ''}
          options={[
            { value: '', label: t('invoice.all') },
            ...CONTRACT_STATUSES.map((value) => ({
              value,
              label: t(`invoice.contract.statuses.${value}`),
            })),
          ]}
        />
        <Button type="submit">{t('invoice.find')}</Button>
      </form>
      {rows.length ? (
        <Table
          caption={t('invoice.contract.title')}
          rows={rows}
          rowKey={({ id }) => id}
          columns={[
            {
              key: 'number',
              header: t('invoice.number'),
              cell: ({ id, number }) => (
                <TextLink
                  href={'/app/contracts/' + id}
                  className="-my-2 inline-flex min-h-control items-center py-2 @xl:my-0 @xl:min-h-8 @xl:py-0"
                >
                  {t('invoice.contract.one', { number })}
                </TextLink>
              ),
            },
            { key: 'title', header: t('invoice.contract.subject'), cell: ({ title }) => title },
            { key: 'who', header: t('invoice.who'), cell: ({ name }) => name },
            {
              key: 'status',
              header: t('invoice.state'),
              cell: (row) => <ContractBadge status={row.status} t={t} />,
            },
            {
              key: 'end',
              header: t('invoice.contract.endsOn'),
              cell: ({ endsOn }) =>
                endsOn ? (
                  <DayText day={endsOn} t={t} calendar={calendar} />
                ) : (
                  <span aria-hidden>—</span>
                ),
            },
          ]}
        />
      ) : (
        <EmptyState
          title={t('invoice.noMatchTitle')}
          text={t('invoice.noMatchText')}
          action={<TextLink href="/app/contracts">{t('invoice.showAll')}</TextLink>}
        />
      )}
    </div>
  );
}
