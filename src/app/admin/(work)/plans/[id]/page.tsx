import type { ReactNode } from 'react';
import { read } from '@/app/admin/run';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { Section } from '@/components/ui/card';
import { DateField } from '@/components/ui/date/date-field';
import { Table } from '@/components/ui/table';
import { SelectField } from '@/components/ui/text-field';
import { Ltr, MoneyText, NumberText } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import { isModule } from '@/lib/business/modules';
import { CURRENCIES, type CurrencyCode } from '@/lib/money/currency';
import { readPlan, type PlanPage as Plan } from '@/lib/platform/product/plans';
import { requirePlatform } from '@/lib/platform/server';
import { dayIn } from '@/lib/time';
import {
  ADMIN_ZONE,
  Facts,
  HistoryList,
  Missing,
  planName,
  ProofFirst,
  ProvedDialog,
  When,
} from '../../businesses/parts/shared';
import { WorkForm } from '../../businesses/parts/work-dialog';
import { save, savePrice, setRetired } from '../actions';
import { PlanFields } from '../plan-form';
import { PriceFields } from '../price-fields';

type Line = Plan['prices'][number];

export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requirePlatform('plan.view');
  const { id } = await params;
  const { found: plan } = await read(staff, (scope) => readPlan(scope, id));
  if (!plan) return <Missing />;
  const t = await getT();
  const here = `/admin/plans/${plan.id}`;
  const name = planName(t, plan);
  const labels = Object.fromEntries(
    Object.keys(CURRENCIES).map((code) => [
      code,
      code === 'IRR' ? t('platformBusiness.plans.toman') : code,
    ]),
  ) as Record<CurrencyCode, string>;
  return (
    <div className="grid max-w-3xl gap-10">
      <header className="grid gap-4">
        <BackLink href="/admin/plans">{t('platformBusiness.plans.title')}</BackLink>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 text-xl wrap-anywhere">{name}</h1>
          {plan.isDefault && <Badge>{t('platformBusiness.plans.default')}</Badge>}
          {plan.retiredAt && <Badge tone="warning">{t('platformBusiness.plans.retired')}</Badge>}
        </div>
        <Facts
          rows={[
            [t('platformBusiness.plans.code'), <Ltr key="c">{plan.code}</Ltr>],
            [
              t('platformBusiness.plans.customers'),
              <NumberText key="n" value={plan.customers} t={t} />,
            ],
          ]}
        />
      </header>
      <Section
        title={t('platformBusiness.plans.prices')}
        text={t('platformBusiness.plans.pricesText')}
        actions={
          plan.canEdit && (
            <ProvedDialog
              staff={staff}
              here={here}
              label={t('platformBusiness.plans.newPrice')}
              title={t('platformBusiness.plans.newPriceTitle', { plan: name })}
              text={t('platformBusiness.plans.newPriceText')}
              submit={t('platformBusiness.plans.newPriceSubmit')}
              done={t('platformBusiness.plans.priceAdded')}
              action={savePrice.bind(null, plan.id)}
            >
              <SelectField
                name="period"
                label={t('platformBusiness.plans.period')}
                options={(['month', 'year'] as const).map((value) => ({
                  value,
                  label: t(`platformBusiness.period.${value}`),
                }))}
                required
              />
              <PriceFields
                labels={labels}
                texts={{
                  currency: t('platformBusiness.plans.currency'),
                  amount: t('platformBusiness.plans.amount'),
                  amountHint: t('platformBusiness.plans.amountHint'),
                }}
              />
              <DateField
                name="fromDay"
                label={t('platformBusiness.plans.from')}
                hint={t('platformBusiness.plans.fromHint')}
                zone={ADMIN_ZONE}
                min={dayIn(new Date(), ADMIN_ZONE)}
              />
            </ProvedDialog>
          )
        }
      >
        {plan.prices.length === 0 ? (
          <p className="text-sm text-secondary">{t('platformBusiness.plans.noPrice')}</p>
        ) : (
          <Table<Line>
            caption={t('platformBusiness.plans.prices')}
            rows={plan.prices}
            rowKey={(line) => line.id}
            columns={[
              {
                key: 'price',
                header: t('platformBusiness.plans.amount'),
                cell: (line) => <MoneyText value={line.price} t={t} />,
              },
              {
                key: 'period',
                header: t('platformBusiness.plans.period'),
                cell: (line) => t(`platformBusiness.period.${line.period}`),
              },
              {
                key: 'region',
                header: t('platformBusiness.plans.region'),
                cell: (line) => t(`business.regions.${line.region}`),
              },
              {
                key: 'from',
                header: t('platformBusiness.plans.from'),
                cell: (line) => <When at={line.validFrom} t={t} day />,
              },
              {
                key: 'state',
                header: t('platformBusiness.list.status'),
                cell: (line) => (
                  <Badge tone={line.state === 'now' ? 'success' : 'neutral'}>
                    {t(`platformBusiness.plans.states.${line.state}`)}
                  </Badge>
                ),
              },
            ]}
          />
        )}
      </Section>
      <Section
        title={t('platformBusiness.plans.content')}
        text={t('platformBusiness.plans.contentText', { count: plan.customers })}
      >
        {plan.canEdit ? (
          <ProofFirst staff={staff} here={here}>
            <div className="max-w-lg">
              <WorkForm
                action={save.bind(null, plan.id)}
                lists={['modules']}
                submit={t('ui.save')}
                done={t('platformBusiness.plans.saved')}
              >
                <PlanFields t={t} now={plan} />
              </WorkForm>
            </div>
          </ProofFirst>
        ) : (
          <Facts
            rows={[
              ...plan.limits.map(({ name, value }): [string, ReactNode] => [
                t(`platformBusiness.limits.names.${name}`),
                value === null ? (
                  t('platformBusiness.limits.none')
                ) : (
                  <NumberText key={name} value={value} t={t} />
                ),
              ]),
              [
                t('platformBusiness.modules.title'),
                new Intl.ListFormat(t.locale).format(
                  plan.modules.filter(isModule).map((module) => t(`business.modules.${module}`)),
                ) || t('platformBusiness.plans.noModules'),
              ],
            ]}
          />
        )}
      </Section>
      {plan.canEdit && !plan.isDefault && (
        <Section
          title={t('platformBusiness.plans.retireSection')}
          text={t('platformBusiness.plans.retireInfo')}
        >
          <div>
            {plan.retiredAt ? (
              <ProvedDialog
                key="offer"
                staff={staff}
                here={here}
                label={t('platformBusiness.plans.offer')}
                title={t('platformBusiness.plans.offerTitle', { plan: name })}
                text={t('platformBusiness.plans.offerText')}
                submit={t('platformBusiness.plans.offer')}
                done={t('platformBusiness.plans.offered')}
                action={setRetired.bind(null, plan.id, false)}
              />
            ) : (
              <ProvedDialog
                key="retire"
                staff={staff}
                here={here}
                label={t('platformBusiness.plans.retire')}
                title={t('platformBusiness.plans.retireTitle', { plan: name })}
                text={t('platformBusiness.plans.retireText')}
                submit={t('platformBusiness.plans.retire')}
                isDanger
                done={t('platformBusiness.plans.retireDone')}
                action={setRetired.bind(null, plan.id, true)}
              />
            )}
          </div>
        </Section>
      )}
      <Section title={t('platformBusiness.did.title')}>
        <HistoryList lines={plan.history} t={t} />
      </Section>
    </div>
  );
}
