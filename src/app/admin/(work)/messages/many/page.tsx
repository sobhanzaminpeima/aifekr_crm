import { read } from '@/app/admin/run';
import { BackLink } from '@/components/ui/back-link';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date/date-field';
import { SelectField, TextArea, TextField } from '@/components/ui/text-field';
import { platformDatabase } from '@/lib/db';
import { getT } from '@/lib/i18n/server';
import { planNames } from '@/lib/platform/business/look';
import { SUBSCRIPTION_STATUSES } from '@/lib/platform/business/plan';
import { mailingPreview, type MailFilter } from '@/lib/platform/messages';
import { LEVELS } from '@/lib/platform/resellers';
import { requirePlatform } from '@/lib/platform/server';
import { MAX_TEXT } from '@/lib/talk/limits';
import { one, type Query } from '../../businesses/pages';
import { ADMIN_ZONE, Missing, PageHead, planName, ProofFirst } from '../../businesses/parts/shared';
import { WorkForm } from '../../businesses/parts/work-dialog';
import { sendMany } from '../actions';

const HERE = '/admin/messages/many';
const known = <Value extends string>(values: readonly Value[], value: string) =>
  values.find((item) => item === value);

export default async function OurMailingPage({ searchParams }: { searchParams: Query }) {
  const staff = await requirePlatform('mailing.send');
  const params = await searchParams;
  const { found } = await read(staff, async (scope) => {
    const plans = await planNames(scope);
    const region = known(['iran', 'international'] as const, one(params.region));
    const filter: MailFilter =
      one(params.target) === 'resellers'
        ? { target: 'resellers', region, level: known(LEVELS, one(params.level)) }
        : {
            target: 'businesses',
            region,
            planId: plans.find(({ id }) => id === one(params.plan))?.id,
            subscription: known(SUBSCRIPTION_STATUSES, one(params.subscription)),
          };
    return { plans, filter, preview: await mailingPreview(scope, filter) };
  });
  if (!found) return <Missing />;
  const { plans, filter, preview } = found;
  const t = await getT();
  const id = await platformDatabase().newId();
  const { target, region = '' } = filter;
  const plan = (target === 'businesses' && filter.planId) || '';
  const subscription = (target === 'businesses' && filter.subscription) || '';
  const level = (target === 'resellers' && filter.level) || '';
  const chosen = { target, region, plan, subscription, level };
  const back = new URLSearchParams(Object.entries(chosen).filter(([, value]) => value));
  const all = t('platformResellers.messages.all');
  return (
    <div className="grid max-w-prose gap-8">
      <BackLink href="/admin/messages">{t('platformResellers.messages.title')}</BackLink>
      <PageHead
        title={t('platformResellers.messages.many')}
        text={t('platformResellers.messages.manyText')}
      />
      <form method="get" action={HERE} className="grid gap-5 sm:grid-cols-2">
        <SelectField
          name="target"
          label={t('platformResellers.messages.target')}
          defaultValue={target}
          options={(['businesses', 'resellers'] as const).map((value) => ({
            value,
            label: t(`platformResellers.messages.${value}`),
          }))}
          required
        />
        <SelectField
          name="region"
          label={t('platformResellers.messages.region')}
          placeholder={all}
          defaultValue={region}
          options={(['iran', 'international'] as const).map((value) => ({
            value,
            label: t(`business.regions.${value}`),
          }))}
        />
        {target === 'resellers' ? (
          <SelectField
            name="level"
            label={t('platformResellers.messages.level')}
            placeholder={all}
            defaultValue={level}
            options={LEVELS.map((value) => ({
              value,
              label: t(`platformResellers.levels.${value}`),
            }))}
          />
        ) : (
          <>
            <SelectField
              name="plan"
              label={t('platformResellers.messages.plan')}
              placeholder={all}
              defaultValue={plan}
              options={plans.map((row) => ({ value: row.id, label: planName(t, row) }))}
            />
            <SelectField
              name="subscription"
              label={t('platformResellers.messages.subscription')}
              placeholder={all}
              defaultValue={subscription}
              options={SUBSCRIPTION_STATUSES.map((value) => ({
                value,
                label: t(`partner.states.${value}`),
              }))}
            />
          </>
        )}
        <div className="self-end">
          <Button type="submit">{t('platformResellers.messages.look')}</Button>
        </div>
      </form>
      {preview.total === 0 ? (
        <p>{t('platformResellers.messages.nobody')}</p>
      ) : (
        <>
          <div className="grid gap-1">
            <p className="font-medium">
              {t('platformResellers.messages.total', { count: preview.total })}
            </p>
            <p className="text-sm text-secondary wrap-anywhere">
              {t('platformResellers.messages.sample', {
                names: new Intl.ListFormat(t.locale, { type: 'unit' }).format(
                  preview.sample.map(({ name }) => name),
                ),
              })}
            </p>
          </div>
          <ProofFirst staff={staff} here={`${HERE}?${back}`}>
            <WorkForm
              action={sendMany}
              submit={t('platformResellers.messages.send')}
              done={t('platformResellers.messages.planned')}
            >
              {Object.entries({ id, ...chosen }).map(([name, value]) => (
                <input key={name} type="hidden" name={name} value={value} />
              ))}
              <TextField name="subject" label={t('talk.subject')} maxLength={100} required />
              <TextArea name="text" label={t('talk.text')} rows={6} maxLength={MAX_TEXT} required />
              <DateField
                name="day"
                label={t('platformResellers.messages.day')}
                hint={t('platformResellers.messages.dayHint')}
                zone={ADMIN_ZONE}
              />
              <TextField
                name="time"
                kind="code"
                label={t('platformResellers.messages.time')}
                autoComplete="off"
              />
              <TextField
                name="typed"
                kind="number"
                label={t('platformResellers.messages.typed')}
                autoComplete="off"
                required
              />
            </WorkForm>
          </ProofFirst>
        </>
      )}
    </div>
  );
}
