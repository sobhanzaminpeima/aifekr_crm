import { Plus } from 'lucide-react';
import { read } from '@/app/admin/run';
import { Badge } from '@/components/ui/badge';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { Table } from '@/components/ui/table';
import { MoneyText, NumberText } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import { listPlans, type PlanRow } from '@/lib/platform/product/plans';
import { requirePlatform } from '@/lib/platform/server';
import { PageHead, planName } from '../businesses/parts/shared';

export default async function PlansPage() {
  const staff = await requirePlatform('plan.view');
  const { found } = await read(staff, listPlans);
  if (!found) return null;
  const t = await getT();
  const { canEdit, plans } = found;
  return (
    <div className="grid gap-6">
      <PageHead
        title={t('platformBusiness.plans.title')}
        text={t('platformBusiness.plans.text')}
        actions={
          canEdit && (
            <ButtonLink href="/admin/plans/new" variant="primary">
              <Plus aria-hidden />
              {t('platformBusiness.plans.add')}
            </ButtonLink>
          )
        }
      />
      {plans.length === 0 ? (
        <EmptyState
          title={t('platformBusiness.plans.none')}
          text={t('platformBusiness.plans.noneText')}
        />
      ) : (
        <Table<PlanRow>
          caption={t('platformBusiness.plans.title')}
          rows={plans}
          rowKey={(plan) => plan.id}
          columns={[
            {
              key: 'name',
              header: t('platformBusiness.plan.name'),
              cell: (plan) => (
                <span className="inline-flex flex-wrap items-center gap-2">
                  <TextLink href={`/admin/plans/${plan.id}`}>{planName(t, plan)}</TextLink>
                  {plan.isDefault && <Badge>{t('platformBusiness.plans.default')}</Badge>}
                  {plan.retiredAt && (
                    <Badge tone="warning">{t('platformBusiness.plans.retired')}</Badge>
                  )}
                </span>
              ),
            },
            {
              key: 'prices',
              header: t('platformBusiness.plans.pricesNow'),
              cell: (plan) =>
                plan.prices.length === 0
                  ? t('platformBusiness.plans.noPrice')
                  : plan.prices.map((line) => (
                      <span key={line.id} className="block">
                        <MoneyText value={line.price} t={t} />{' '}
                        {t(`platformBusiness.period.${line.period}`)}
                      </span>
                    )),
            },
            {
              key: 'users',
              header: t('platformBusiness.limits.names.users'),
              numeric: true,
              cell: ({ limits }) => {
                const { value } = limits.find(({ name }) => name === 'users')!;
                return value === null ? (
                  t('platformBusiness.limits.none')
                ) : (
                  <NumberText value={value} t={t} />
                );
              },
            },
            {
              key: 'modules',
              header: t('platformBusiness.modules.title'),
              numeric: true,
              cell: (plan) => <NumberText value={plan.modules} t={t} />,
            },
            {
              key: 'customers',
              header: t('platformBusiness.plans.customers'),
              numeric: true,
              cell: (plan) => <NumberText value={plan.customers} t={t} />,
            },
          ]}
        />
      )}
    </div>
  );
}
