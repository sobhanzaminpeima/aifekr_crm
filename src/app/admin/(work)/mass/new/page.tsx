import { read } from '@/app/admin/run';
import { BackLink } from '@/components/ui/back-link';
import { Button, TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { SelectField, TextField } from '@/components/ui/text-field';
import { getT } from '@/lib/i18n/server';
import { isMassKind, MASS_KINDS, massPreview, type MassFilter } from '@/lib/platform/business/mass';
import { planNames } from '@/lib/platform/business/look';
import { SUBSCRIPTION_STATUSES } from '@/lib/platform/business/plan';
import { requirePlatform } from '@/lib/platform/server';
import { formatNumber, localDigits } from '@/lib/text/digits';
import { one, type Query } from '../../businesses/pages';
import { PageHead, planName, ProofFirst, ReasonField } from '../../businesses/parts/shared';
import { WorkForm } from '../../businesses/parts/work-dialog';
import { start } from '../actions';
import { kindKey, kindName } from '../words';

const HERE = '/admin/mass/new';
const known = <Value extends string>(values: readonly Value[], value: string) =>
  values.find((item) => item === value);

/** First whom it concerns, then the number and some names, then what shall happen. */
export default async function NewMassPage({ searchParams }: { searchParams: Query }) {
  const staff = await requirePlatform('mass.run');
  const t = await getT();
  const params = await searchParams;
  const kind = one(params.kind);
  const { found } = await read(staff, async (scope) => {
    const plans = await planNames(scope);
    const filter: MassFilter = {
      status: known(['active', 'suspended'] as const, one(params.status)),
      region: known(['iran', 'international'] as const, one(params.region)),
      planId: plans.find(({ id }) => id === one(params.plan))?.id,
      subscription: known(SUBSCRIPTION_STATUSES, one(params.subscription)),
    };
    // Who is suspended already cannot be suspended.
    if (kind === 'business.suspend') filter.status = 'active';
    return {
      plans,
      filter,
      preview: isMassKind(kind) ? await massPreview(scope, filter) : null,
    };
  });
  if (!found) return null;
  const { plans, filter, preview } = found;
  const chosen = Object.entries({
    kind,
    status: filter.status,
    region: filter.region,
    plan: filter.planId,
    subscription: filter.subscription,
  }).filter((entry): entry is [string, string] => Boolean(entry[1]));
  const back = `?${new URLSearchParams(chosen)}`;
  const all = t('platformBusiness.all');
  return (
    <div className="grid max-w-3xl gap-10">
      <div className="grid gap-6">
        <BackLink href="/admin/mass">{t('platformBusiness.mass.title')}</BackLink>
        <PageHead
          title={t('platformBusiness.mass.add')}
          text={t('platformBusiness.mass.addText')}
        />
        {/* A plain form of the browser: the choice stands in the address, and nothing changes yet. */}
        <form method="get" action={HERE} className="grid gap-5 sm:grid-cols-2">
          <SelectField
            name="kind"
            label={t('platformBusiness.mass.kind')}
            defaultValue={kind || MASS_KINDS[0]}
            options={MASS_KINDS.map((value) => ({ value, label: kindName(t, value) }))}
            required
          />
          <SelectField
            name="status"
            label={t('platformBusiness.list.status')}
            placeholder={all}
            defaultValue={filter.status ?? ''}
            options={(['active', 'suspended'] as const).map((value) => ({
              value,
              label: t(`platformBusiness.status.${value}`),
            }))}
          />
          <SelectField
            name="region"
            label={t('business.fields.region')}
            placeholder={all}
            defaultValue={filter.region ?? ''}
            options={(['iran', 'international'] as const).map((value) => ({
              value,
              label: t(`business.regions.${value}`),
            }))}
          />
          <SelectField
            name="plan"
            label={t('platformBusiness.plan.name')}
            placeholder={all}
            defaultValue={filter.planId ?? ''}
            options={plans.map((plan) => ({ value: plan.id, label: planName(t, plan) }))}
          />
          <SelectField
            name="subscription"
            label={t('platformBusiness.plan.status')}
            placeholder={all}
            defaultValue={filter.subscription ?? ''}
            options={SUBSCRIPTION_STATUSES.map((value) => ({
              value,
              label: t(`platformBusiness.plan.statuses.${value}`),
            }))}
          />
          <div className="self-end">
            <Button type="submit">{t('platformBusiness.mass.count')}</Button>
          </div>
        </form>
      </div>
      {preview && isMassKind(kind) && (
        <Section
          title={t('platformBusiness.mass.affected', { count: preview.total })}
          text={t('platformBusiness.mass.affectedText')}
        >
          {preview.total > 0 && (
            <>
              <ul className="list-disc ps-5 text-sm">
                {preview.sample.map(({ id, name }) => (
                  <li key={id} className="wrap-anywhere">
                    <TextLink href={`/admin/businesses/${id}`}>{name}</TextLink>
                  </li>
                ))}
              </ul>
              {preview.total > preview.sample.length && (
                <p className="text-sm text-secondary">
                  {t('platformBusiness.mass.more', {
                    count: preview.total - preview.sample.length,
                  })}
                </p>
              )}
              <ProofFirst staff={staff} here={`${HERE}${back}`}>
                <div className="grid max-w-lg gap-5">
                  <p className="text-sm">{t(`platformBusiness.mass.will.${kindKey[kind]}`)}</p>
                  <WorkForm
                    action={start.bind(null, filter, kind, back)}
                    submit={t('platformBusiness.mass.start', { count: preview.total })}
                    isDanger
                    done={t('platformBusiness.mass.started')}
                  >
                    {kind === 'business.plan' && (
                      <>
                        <SelectField
                          name="planId"
                          label={t('platformBusiness.mass.newPlan')}
                          options={plans
                            .filter(({ retiredAt }) => !retiredAt)
                            .map((plan) => ({ value: plan.id, label: planName(t, plan) }))}
                          required
                        />
                        <SelectField
                          name="price"
                          label={t('platformBusiness.plan.price')}
                          options={(['month', 'year', 'none'] as const).map((value) => ({
                            value,
                            label: t(`platformBusiness.plan.prices.${value}`),
                          }))}
                          required
                        />
                      </>
                    )}
                    {kind === 'business.limits' && (
                      <>
                        <SelectField
                          name="source"
                          label={t('platformBusiness.limits.names.users')}
                          options={(['own', 'plan', 'none'] as const).map((value) => ({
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
                          autoComplete="off"
                        />
                      </>
                    )}
                    <ReasonField t={t} />
                    <TextField
                      name="typed"
                      kind="number"
                      label={t('ui.typedConfirm.label', {
                        expected: localDigits(preview.total, t.locale),
                      })}
                      hint={t('platformBusiness.mass.typedHint', {
                        total: formatNumber(preview.total, t.locale),
                      })}
                      autoComplete="off"
                      required
                    />
                  </WorkForm>
                </div>
              </ProofFirst>
            </>
          )}
        </Section>
      )}
    </div>
  );
}
