import { Section } from '@/components/ui/card';
import { DateField } from '@/components/ui/date/date-field';
import { Meter } from '@/components/ui/meter';
import { SelectField, TextField } from '@/components/ui/text-field';
import { MoneyText } from '@/components/ui/values';
import { formatNumber } from '@/lib/text/digits';
import { PRICE_CHOICES, SUBSCRIPTION_STATUSES } from '@/lib/platform/business/plan';
import { dayIn } from '@/lib/time';
import { saveLimit, savePlan } from '../actions';
import { ADMIN_ZONE, Facts, planName, ProvedDialog, ReasonField, When } from '../parts/shared';
import type { PartProps } from './part';

export function PlanPart({ t, staff, here, found }: PartProps) {
  const { row, rights, subscription, counting, plans } = found;
  if (!subscription) {
    return (
      <Section title={t('platformBusiness.plan.title')}>
        <p className="text-sm text-secondary">{t('platformBusiness.problems.no_subscription')}</p>
      </Section>
    );
  }
  const { planId, status, startedAt, endsAt, agreed } = subscription;
  const own = plans.find((plan) => plan.id === planId)!;
  // A retired plan is only for who has it already.
  const offered = plans.filter((plan) => !plan.retiredAt || plan.id === planId);
  return (
    <Section
      title={t('platformBusiness.plan.title')}
      actions={
        rights.plan &&
        row.status !== 'closed' && (
          <ProvedDialog
            staff={staff}
            here={here}
            label={t('platformBusiness.plan.change')}
            title={t('platformBusiness.plan.changeTitle', { name: row.name })}
            text={t('platformBusiness.plan.changeText')}
            submit={t('ui.save')}
            done={t('platformBusiness.plan.changed')}
            action={savePlan.bind(null, row.id)}
          >
            <SelectField
              name="planId"
              label={t('platformBusiness.plan.name')}
              defaultValue={planId}
              options={offered.map((plan) => ({ value: plan.id, label: planName(t, plan) }))}
              required
            />
            <SelectField
              name="price"
              label={t('platformBusiness.plan.price')}
              hint={t('platformBusiness.plan.priceHint')}
              defaultValue="keep"
              options={PRICE_CHOICES.map((value) => ({
                value,
                label: t(`platformBusiness.plan.prices.${value}`),
              }))}
              required
            />
            <SelectField
              name="status"
              label={t('platformBusiness.plan.status')}
              defaultValue={status}
              options={SUBSCRIPTION_STATUSES.map((value) => ({
                value,
                label: t(`platformBusiness.plan.statuses.${value}`),
              }))}
              required
            />
            <DateField
              name="endDay"
              label={t('platformBusiness.plan.ends')}
              hint={t('platformBusiness.plan.endsHint')}
              zone={ADMIN_ZONE}
              defaultValue={endsAt ? dayIn(endsAt, ADMIN_ZONE) : undefined}
            />
            <ReasonField t={t} />
          </ProvedDialog>
        )
      }
    >
      <Facts
        rows={[
          [t('platformBusiness.plan.name'), planName(t, own)],
          [t('platformBusiness.plan.status'), t(`platformBusiness.plan.statuses.${status}`)],
          [
            t('platformBusiness.plan.agreed'),
            agreed ? (
              <span key="p">
                <MoneyText value={agreed.price} t={t} />{' '}
                {t(`platformBusiness.period.${agreed.period}`)}
              </span>
            ) : (
              t('platformBusiness.plan.noPrice')
            ),
          ],
          [t('platformBusiness.plan.started'), <When key="s" at={startedAt} t={t} day />],
          [
            t('platformBusiness.plan.ends'),
            endsAt ? <When key="e" at={endsAt} t={t} day /> : t('platformBusiness.plan.noEnd'),
          ],
        ]}
      />
      {counting && counting.id !== planId && (
        <p className="text-sm text-warning">
          {t('platformBusiness.plan.isOver', { plan: planName(t, counting) })}
        </p>
      )}
    </Section>
  );
}

export function LimitsPart({ t, staff, here, found }: PartProps) {
  const { row, rights, limits } = found;
  const words = (value: number | null) =>
    value === null ? t('platformBusiness.limits.none') : formatNumber(value, t.locale);
  return (
    <Section title={t('platformBusiness.limits.title')}>
      <ul className="grid gap-4">
        {limits.map(({ name, used, ofPlan, own }) => {
          const limit = own ? own.value : ofPlan;
          const label = t(`platformBusiness.limits.names.${name}`);
          return (
            <li key={name} className="grid gap-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p>
                  {label}:{' '}
                  {used === null
                    ? words(limit)
                    : t('platformBusiness.limits.used', {
                        used: formatNumber(used, t.locale),
                        limit: words(limit),
                      })}
                  {own && (
                    <span className="block text-secondary">
                      {t('platformBusiness.limits.own', { limit: words(ofPlan) })}
                    </span>
                  )}
                </p>
                {rights.limits && row.status !== 'closed' && (
                  <ProvedDialog
                    staff={staff}
                    here={here}
                    label={t('platformBusiness.limits.change')}
                    fullLabel={t('platformBusiness.limits.changeOf', { limit: label })}
                    title={t('platformBusiness.limits.changeOf', { limit: label })}
                    text={t('platformBusiness.limits.changeText')}
                    submit={t('ui.save')}
                    done={t('platformBusiness.limits.changed')}
                    action={saveLimit.bind(null, row.id, name)}
                  >
                    <SelectField
                      name="source"
                      label={t('platformBusiness.limits.source')}
                      defaultValue={own ? (own.value === null ? 'none' : 'own') : 'plan'}
                      options={(['plan', 'own', 'none'] as const).map((value) => ({
                        value,
                        label: t(`platformBusiness.limits.sources.${value}`),
                      }))}
                      required
                    />
                    <TextField
                      name="value"
                      kind="number"
                      label={t('platformBusiness.limits.value')}
                      hint={t('platformBusiness.limits.valueHint')}
                      defaultValue={own?.value ?? undefined}
                      autoComplete="off"
                    />
                    <ReasonField t={t} />
                  </ProvedDialog>
                )}
              </div>
              {limit !== null && used !== null && (
                <Meter
                  percent={limit === 0 ? 100 : (used * 100) / limit}
                  tone={used > limit ? 'danger' : used === limit ? 'warning' : 'neutral'}
                />
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
