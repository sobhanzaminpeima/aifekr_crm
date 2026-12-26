import { PageHead } from '@/app/admin/(work)/businesses/parts/shared';
import { TermsFacts } from '@/components/reseller/terms';
import { Section } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/states';
import { requireSignedIn } from '@/lib/accounts/server';
import { getT } from '@/lib/i18n/server';
import { authorizePartner, mayPartner } from '@/lib/resellers/roles';
import { termsOf } from '@/lib/resellers/sales';
import { read } from '../../run';
import { agree } from '../actions';
import { Missing, Proved, whenOf } from '../parts';

export default async function TermsPage() {
  const found = await read(async (s) => {
    authorizePartner(s, 'terms.view');
    return {
      ...(await termsOf(s)),
      region: s.house.region,
      mayAgree: mayPartner(s.me.role, 'terms.agree'),
    };
  });
  if (!found) return <Missing />;
  const { agreed, offered, all, region, mayAgree } = found;
  const { provedNow } = await requireSignedIn();
  const t = await getT();
  const when = whenOf(region, t);
  const past = all.filter((one) => one.agreedAt && one.id !== agreed?.id);
  return (
    <div className="grid gap-10">
      <PageHead title={t('partner.terms.title')} text={t('partner.terms.text')} />
      {!agreed && !offered && (
        <EmptyState title={t('partner.terms.none')} text={t('partner.terms.noneText')} />
      )}
      {offered && (
        <Section title={t('partner.terms.offered')}>
          <TermsFacts terms={offered} day={when} t={t} />
          {mayAgree && (
            <div>
              <Proved
                provedNow={provedNow}
                here="/partner/terms"
                variant="primary"
                label={t('partner.terms.agree')}
                title={t('partner.terms.agreeTitle')}
                text={t('partner.terms.agreeText')}
                submit={t('partner.terms.agree')}
                done={t('partner.terms.agreed')}
                action={agree.bind(null, offered.id)}
              />
            </div>
          )}
        </Section>
      )}
      {agreed && (
        <Section title={t('partner.terms.now')}>
          <p className="text-sm text-secondary">
            {t('partner.terms.agreedAt')} {when(agreed.agreedAt!)}
          </p>
          <TermsFacts terms={agreed} day={when} t={t} />
        </Section>
      )}
      {past.length > 0 && (
        <Section title={t('partner.terms.past')}>
          {past.map((one) => (
            <details key={one.id} className="border-t border-border py-3">
              <summary className="min-h-control cursor-pointer content-center">
                {t('partner.terms.agreedAt')} {when(one.agreedAt!)}
              </summary>
              <TermsFacts terms={one} day={when} t={t} />
            </details>
          ))}
        </Section>
      )}
    </div>
  );
}
