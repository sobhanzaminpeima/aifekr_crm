import { ActButton } from '@/app/app/account/parts/act-button';
import { ToastForm } from '@/app/app/account/parts/toast-form';
import { Section } from '@/components/ui/card';
import { SubmitButton } from '@/components/ui/form';
import { Table } from '@/components/ui/table';
import { TextField } from '@/components/ui/text-field';
import { DateText, Ltr, NumberText } from '@/components/ui/values';
import { placeOfBusiness } from '@/lib/billing/rules';
import { authorize } from '@/lib/access';
import { getT } from '@/lib/i18n/server';
import { readReferral } from '@/lib/referral';
import { providerOf } from '@/lib/resellers/provider';
import { formatNumber } from '@/lib/text/digits';
import { notFound } from 'next/navigation';
import { Head } from '../../../products/parts';
import { Blocked } from '../../blocked';
import { look } from '../../work';
import { claim, recommend } from '../actions';
import { PLAN } from '../work';

const STATES = ['waiting', 'earned', 'refused'] as const;

/** The code of this business, what came of it, and the code of somebody who recommended us. */
export default async function ReferralPage() {
  const { why, found } = await look(async (s) => {
    await authorize(s, 'subscription.change');
    if (await providerOf(s)) return null;
    return {
      ...(await readReferral(s)),
      place: await placeOfBusiness(s),
      business: s.businessId,
    };
  });
  if (why) return <Blocked why={why} />;
  if (!found) notFound();
  const t = await getT();
  const { code, given, units, canClaim, place, business } = found;
  return (
    <div className="grid max-w-2xl min-w-0 gap-8">
      <Head
        back={{ href: PLAN, label: t('billing.choose.back') }}
        title={t('billing.referral.title')}
      />
      <div className="grid justify-items-start gap-4">
        <p>{t('billing.referral.text', { units: formatNumber(units, t.locale) })}</p>
        <p className="text-sm text-secondary">{t('billing.referral.rules')}</p>
        {code ? (
          <p>
            {t('billing.referral.code')}:{' '}
            <span className="text-lg font-bold tracking-wide select-all">
              <Ltr>{code}</Ltr>
            </span>
          </p>
        ) : (
          <ActButton
            variant="primary"
            label={t('billing.referral.make')}
            action={recommend.bind(null, business)}
          />
        )}
      </div>
      {code && (
        <Section title={t('billing.referral.given')}>
          {given.length === 0 ? (
            <p className="text-sm text-secondary">{t('billing.referral.none')}</p>
          ) : (
            <Table
              caption={t('billing.referral.given')}
              rows={given}
              rowKey={({ id }) => id}
              columns={[
                {
                  key: 'day',
                  header: t('billing.referral.day'),
                  cell: ({ createdAt }) => <DateText value={createdAt} zone={place.zone} t={t} />,
                },
                {
                  key: 'state',
                  header: t('billing.referral.state'),
                  cell: ({ state }) =>
                    t(
                      `billing.referral.states.${STATES.find((one) => one === state) ?? 'waiting'}`,
                    ),
                },
                {
                  key: 'units',
                  header: t('billing.referral.units'),
                  numeric: true,
                  cell: ({ units: got }) => <NumberText value={got} t={t} />,
                },
              ]}
            />
          )}
        </Section>
      )}
      {canClaim && (
        <Section title={t('billing.referral.claim')} text={t('billing.referral.claimText')}>
          <ToastForm action={claim.bind(null, business)} done={t('billing.referral.claimed')} clear>
            <TextField
              name="code"
              kind="code"
              label={t('billing.referral.link')}
              maxLength={20}
              autoComplete="off"
              required
            />
            <div>
              <SubmitButton variant="secondary">{t('billing.referral.claimDo')}</SubmitButton>
            </div>
          </ToastForm>
        </Section>
      )}
    </div>
  );
}
