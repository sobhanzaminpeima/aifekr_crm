import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { BrandStyle } from '@/components/shell/brand-style';
import { WorkFrame } from '@/components/shell/work-frame';
import { TextLink } from '@/components/ui/button';
import { getT } from '@/lib/i18n/server';
import { readPreferences } from '@/lib/preferences/server';
import { mayPartner } from '@/lib/resellers/roles';
import { partnerHere } from '@/lib/resellers/server';
import { partnerMenu } from './menu';
import { LeavePanel } from './sign-out';

export async function generateMetadata(): Promise<Metadata> {
  const { house, brand } = await partnerHere();
  const t = await getT();
  return {
    title: `${t('partner.title')} · ${brand?.name ?? house.name}`,
    robots: { index: false },
  };
}

/** The panel of a reseller. Each page asks asPartner() itself: a layout is no guard. */
export default async function PartnerLayout({ children }: { children: ReactNode }) {
  const { me, house, brand, unread, hasOffer } = await partnerHere();
  const [t, preferences, sent] = await Promise.all([getT(), readPreferences(), headers()]);
  const seesMoney = mayPartner(me.role, 'money.view');
  const state =
    house.status === 'stopped' || house.status === 'ended'
      ? house.status
      : house.stage === 'good'
        ? null
        : house.stage;
  const line = 'flex flex-wrap items-center gap-x-3 px-4 py-2 text-sm lg:px-8';
  return (
    <>
      <BrandStyle colour={brand?.colour ?? undefined} nonce={sent.get('x-nonce') ?? undefined} />
      <WorkFrame
        t={t}
        area="partner"
        place={{
          name: brand?.name ?? house.name,
          href: '/partner',
          detail: t(`partner.roles.${me.role}`),
        }}
        groups={partnerMenu(t, me.role, unread)}
        preferences={preferences}
        tools={<LeavePanel label={t('partner.signOut')} />}
        banner={
          <>
            {state && (
              <p className={`${line} bg-warning-soft text-warning`}>
                {t(`partner.state.${state}`)}
                {seesMoney && state !== 'stopped' && state !== 'ended' && (
                  <TextLink href="/partner/money">{t('partner.state.pay')}</TextLink>
                )}
              </p>
            )}
            {hasOffer && mayPartner(me.role, 'terms.agree') && (
              <p className={`${line} bg-info-soft text-info`}>
                {t('partner.state.terms')}
                <TextLink href="/partner/terms">{t('partner.state.seeTerms')}</TextLink>
              </p>
            )}
          </>
        }
      >
        {children}
      </WorkFrame>
    </>
  );
}
