import { redirect } from 'next/navigation';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { SelectField, TextArea } from '@/components/ui/text-field';
import { authorize } from '@/lib/access';
import { billingOverview, LEAVE_REASONS } from '@/lib/billing/plan';
import { placeOfBusiness } from '@/lib/billing/rules';
import { getT } from '@/lib/i18n/server';
import { dayIn, formatDay } from '@/lib/time';
import { Head } from '../../../products/parts';
import { Blocked } from '../../blocked';
import { look } from '../../work';
import { cancel, pause } from '../actions';
import { PLAN } from '../work';

/** The second and last step: the link on the page before, and one button here. No reason is needed. */
export default async function Cancel() {
  const { why, found } = await look(async (s) => {
    await authorize(s, 'subscription.change');
    return {
      business: s.businessId,
      billing: await billingOverview(s),
      place: await placeOfBusiness(s),
    };
  });
  if (why) return <Blocked why={why} />;
  const { business, billing, place } = found;
  const { sub } = billing;
  if (!billing.isRunning || sub?.cancelledAt) redirect(PLAN);
  const t = await getT();
  const isOver = !sub?.endsAt || sub.endsAt <= billing.now;
  const paying = billing.invoices.some(
    (one) =>
      one.kind === 'plan' &&
      one.status === 'open' &&
      one.payments.some(
        ({ status, askedAt }) => status === 'reported' || (status === 'started' && askedAt),
      ),
  );
  const canPause =
    billing.isDirect && sub?.status === 'active' && !!sub.price && sub.price.amount > 0n;
  return (
    <div className="grid max-w-prose min-w-0 gap-8">
      <Head
        back={{ href: PLAN, label: t('billing.choose.back') }}
        title={t('billing.leave.title')}
      />
      <div className="grid gap-2">
        <p>
          {isOver
            ? t('billing.leave.textNow')
            : t('billing.leave.text', {
                day: formatDay(
                  dayIn(billing.lastDay!, place.zone),
                  t.locale,
                  undefined,
                  place.calendar,
                ),
              })}
        </p>
        <p>{t('billing.leave.keeps')}</p>
        {paying && <p>{t('billing.leave.paying')}</p>}
        <p>
          {t('billing.leave.exports')}{' '}
          <TextLink href="/app/pilot/data">{t('billing.leave.export')}</TextLink>
        </p>
      </div>
      <Form action={cancel.bind(null, business)} className="max-w-md">
        <SelectField
          name="reason"
          label={t('billing.leave.why')}
          options={[
            { value: '', label: '—' },
            ...LEAVE_REASONS.map((value) => ({
              value,
              label: t(`billing.leave.reasons.${value === 'other' ? 'another' : value}`),
            })),
          ]}
        />
        <TextArea name="text" label={t('billing.leave.words')} rows={2} maxLength={500} />
        <div className="flex flex-wrap gap-3">
          <SubmitButton>{t('billing.leave.do')}</SubmitButton>
          <ButtonLink href={PLAN}>{t('billing.now.keep')}</ButtonLink>
        </div>
      </Form>
      {canPause && (
        <section className="grid gap-3 border-t border-border pt-6">
          <h2 className="text-lg">{t('billing.leave.pauseTitle')}</h2>
          <p>{t('billing.leave.pauseText')}</p>
          <Form action={pause.bind(null, business)} className="max-w-md">
            <SelectField
              name="months"
              label={t('billing.leave.months')}
              options={[1, 2, 3].map((count) => ({
                value: String(count),
                label: t('billing.leave.month', { count }),
              }))}
            />
            <div>
              <SubmitButton variant="secondary">{t('billing.leave.pause')}</SubmitButton>
            </div>
          </Form>
        </section>
      )}
    </div>
  );
}
