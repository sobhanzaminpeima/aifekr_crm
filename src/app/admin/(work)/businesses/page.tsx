import { Plus } from 'lucide-react';
import { read } from '@/app/admin/run';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { CursorNav } from '@/components/ui/cursor-nav';
import { EmptyState } from '@/components/ui/states';
import { Table } from '@/components/ui/table';
import { SelectField, TextField } from '@/components/ui/text-field';
import { NumberText } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import { mayPlatform } from '@/lib/platform/actions';
import { listBusinesses, type BusinessList } from '@/lib/platform/business/look';
import { SUBSCRIPTION_STATUSES } from '@/lib/platform/business/plan';
import { requirePlatform } from '@/lib/platform/server';
import { search } from './actions';
import { one, wayOf, type Query } from './pages';
import { PageHead, planName, StatusBadge, When } from './parts/shared';
import { SearchForm } from './search-form';

type Row = BusinessList['rows'][number];

export default async function BusinessesPage({ searchParams }: { searchParams: Query }) {
  const staff = await requirePlatform('business.view');
  const t = await getT();
  const params = await searchParams;
  const filter = {
    q: one(params.q),
    status: one(params.status),
    plan: one(params.plan),
    region: one(params.region),
    subscription: one(params.subscription),
  };
  const way = wayOf('/admin/businesses', filter, one(params.way));
  const { found } = await read(staff, (scope) =>
    listBusinesses(scope, {
      search: filter.q,
      status: filter.status,
      planId: filter.plan,
      region: filter.region,
      subscription: filter.subscription,
      before: way.cursor,
    }),
  );
  if (!found) return null;
  const { rows, hasMore, plans } = found;
  const nameOfPlan = (id: string | null) => {
    const plan = plans.find((one) => one.id === id);
    return plan ? planName(t, plan) : t('platformBusiness.list.noPlan');
  };
  const isFiltered = Object.values(filter).some(Boolean);
  return (
    <div className="grid gap-6">
      <PageHead
        title={t('platformBusiness.list.title')}
        actions={
          mayPlatform(staff.role, 'business.create') && (
            <ButtonLink href="/admin/businesses/new" variant="primary">
              <Plus aria-hidden />
              {t('platformBusiness.create.go')}
            </ButtonLink>
          )
        }
      />
      <SearchForm action={search} submit={t('platformBusiness.list.search')}>
        <TextField
          name="q"
          label={t('platformBusiness.list.q')}
          hint={t('platformBusiness.list.qHint')}
          defaultValue={filter.q}
          autoComplete="off"
          required
        />
        <SelectField
          key={`status-${filter.status}`}
          name="status"
          label={t('platformBusiness.list.status')}
          defaultValue={filter.status}
          placeholder={t('platformBusiness.all')}
          options={(['active', 'suspended', 'closed'] as const).map((value) => ({
            value,
            label: t(`platformBusiness.status.${value}`),
          }))}
          required
        />
        <SelectField
          key={`plan-${filter.plan}`}
          name="plan"
          label={t('platformBusiness.list.plan')}
          defaultValue={filter.plan}
          placeholder={t('platformBusiness.all')}
          options={plans.map((plan) => ({ value: plan.id, label: planName(t, plan) }))}
          required
        />
        <SelectField
          key={`region-${filter.region}`}
          name="region"
          label={t('business.fields.region')}
          defaultValue={filter.region}
          placeholder={t('platformBusiness.all')}
          options={(['iran', 'international'] as const).map((value) => ({
            value,
            label: t(`business.regions.${value}`),
          }))}
          required
        />
        <SelectField
          key={`subscription-${filter.subscription}`}
          name="subscription"
          label={t('platformBusiness.plan.status')}
          defaultValue={filter.subscription}
          placeholder={t('platformBusiness.all')}
          options={SUBSCRIPTION_STATUSES.map((value) => ({
            value,
            label: t(`platformBusiness.plan.statuses.${value}`),
          }))}
          required
        />
      </SearchForm>
      {rows.length === 0 ? (
        <EmptyState
          title={t(isFiltered ? 'platformBusiness.list.noneFound' : 'platformBusiness.list.none')}
          text={t(
            isFiltered ? 'platformBusiness.list.noneFoundText' : 'platformBusiness.list.noneText',
          )}
          action={
            isFiltered && (
              <ButtonLink href="/admin/businesses">{t('platformBusiness.list.showAll')}</ButtonLink>
            )
          }
        />
      ) : (
        <Table<Row>
          caption={t('platformBusiness.list.title')}
          rows={rows}
          rowKey={(row) => row.id}
          columns={[
            {
              key: 'name',
              header: t('platformBusiness.list.name'),
              cell: (row) => (
                <TextLink href={`/admin/businesses/${row.id}`} className="wrap-anywhere">
                  {row.name}
                </TextLink>
              ),
            },
            {
              key: 'status',
              header: t('platformBusiness.list.status'),
              cell: (row) => <StatusBadge status={row.status} t={t} />,
            },
            {
              key: 'plan',
              header: t('platformBusiness.list.plan'),
              cell: (row) => nameOfPlan(row.planId),
            },
            {
              key: 'members',
              header: t('platformBusiness.list.members'),
              numeric: true,
              cell: (row) => <NumberText value={row.members} t={t} />,
            },
            {
              key: 'seen',
              header: t('platformBusiness.list.seen'),
              cell: (row) =>
                row.lastSeenAt ? (
                  <When at={row.lastSeenAt} t={t} day />
                ) : (
                  t('platformBusiness.never')
                ),
            },
          ]}
        />
      )}
      {(way.previous || hasMore) && (
        <CursorNav
          t={t}
          previous={way.previous}
          next={hasMore ? way.next(rows.at(-1)!.id) : undefined}
        />
      )}
    </div>
  );
}
