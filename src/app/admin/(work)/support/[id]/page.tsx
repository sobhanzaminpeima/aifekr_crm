import type { ReactNode } from 'react';
import { AskFirst } from '@/app/app/account/parts/ask-first';
import { zoneOf } from '@/app/app/account/work';
import { Until } from '@/app/app/support-access/until';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/states';
import { DateText, NumberText } from '@/components/ui/values';
import { INDUSTRIES } from '@/lib/business/industries';
import { platformDatabase } from '@/lib/db';
import { getT } from '@/lib/i18n/server';
import type { Translate } from '@/lib/i18n/translate';
import { requirePlatform } from '@/lib/platform/server';
import { visitBusiness, type BusinessVisit } from '@/lib/platform/support/visit';
import { end } from '../actions';

const BACK = '/admin/support';

/** Inside the business of a customer. Every opening of this page is a line in the log of the owner. */
export default async function VisitPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requirePlatform('support.enter');
  const [t, { id }] = await Promise.all([getT(), params]);
  const visit = await visitBusiness(platformDatabase(), staff, id);
  if (!visit) {
    return (
      <EmptyState
        level={1}
        title={t('platformSupport.visit.overTitle')}
        text={t('platformSupport.visit.overText')}
        action={<ButtonLink href={BACK}>{t('platformSupport.ask.back')}</ButtonLink>}
      />
    );
  }
  const { access, businessName: business } = visit;
  return (
    <Until end={access.endsAt.toISOString()}>
      <article className="overflow-hidden rounded-lg border-4 border-warning">
        <header className="flex flex-wrap items-center gap-x-4 gap-y-3 bg-warning-soft p-4">
          <div className="grid min-w-0 grow basis-60 gap-1">
            <p className="text-sm text-warning">{t('platformSupport.visit.frame')}</p>
            <h1 className="text-xl wrap-anywhere">
              <bdi>{business}</bdi>
            </h1>
            <p className="flex flex-wrap gap-x-3 text-sm">
              <strong>{t(`support.scopes.${access.scope}`)}</strong>
              <span>
                {t('platformSupport.visit.until')}{' '}
                <DateText value={access.endsAt} zone={zoneOf(t.locale)} t={t} withTime />
              </span>
            </p>
          </div>
          <ButtonLink href={BACK}>{t('platformSupport.visit.leave')}</ButtonLink>
          <AskFirst
            label={t('platformSupport.access.end')}
            fullLabel={t('platformSupport.access.endOf', { business })}
            title={t('platformSupport.access.endTitle', { business })}
            text={t('platformSupport.access.endText')}
            done={t('platformSupport.access.ended')}
            action={end.bind(null, id)}
          />
        </header>
        <div className="grid gap-8 p-4 sm:p-5">
          <p className="text-sm text-secondary">{t('platformSupport.visit.logged')}</p>
          <About t={t} {...visit} />
          <Modules t={t} {...visit} />
        </div>
      </article>
    </Until>
  );
}

const isIndustry = (name: string | null): name is (typeof INDUSTRIES)[number] =>
  (INDUSTRIES as readonly (string | null)[]).includes(name);

function About({ t, found }: { t: Translate } & BusinessVisit) {
  const { industry, region, createdAt, members, branches, plan, endsAt, isUnpaid } = found;
  const zone = zoneOf(t.locale);
  const facts: { name: string; value: ReactNode }[] = [
    {
      name: t('platformSupport.visit.industry'),
      value: isIndustry(industry)
        ? t(`business.industries.${industry}`)
        : t('platformSupport.visit.noIndustry'),
    },
    { name: t('platformSupport.visit.region'), value: t(`business.regions.${region}`) },
    {
      name: t('platformSupport.visit.since'),
      value: <DateText value={createdAt} zone={zone} t={t} />,
    },
    { name: t('platformSupport.visit.members'), value: <NumberText value={members} t={t} /> },
    { name: t('platformSupport.visit.branches'), value: <NumberText value={branches} t={t} /> },
    {
      name: t('platformSupport.visit.plan'),
      value: (
        <>
          <bdi>{t.locale === 'fa' ? plan.nameFa : plan.nameEn}</bdi>{' '}
          {isUnpaid && <Badge tone="warning">{t('platformSupport.visit.unpaid')}</Badge>}
        </>
      ),
    },
  ];
  if (endsAt) {
    facts.push({
      name: t('platformSupport.visit.planEnds'),
      value: <DateText value={endsAt} zone={zone} t={t} />,
    });
  }
  return (
    <Section title={t('platformSupport.visit.aboutTitle')}>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {facts.map(({ name, value }) => (
          <div key={name}>
            <dt className="text-sm text-secondary">{name}</dt>
            <dd className="wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

function Modules({ t, found }: { t: Translate } & BusinessVisit) {
  return (
    <Section title={t('platformSupport.visit.modulesTitle')}>
      {found.modules.length === 0 && (
        <p className="text-sm text-secondary">{t('platformSupport.visit.noModules')}</p>
      )}
      <ul className="grid gap-2 sm:grid-cols-2">
        {found.modules.map(({ name, isOn }) => (
          <li key={name} className="flex items-center justify-between gap-3">
            {t(`business.modules.${name}`)}
            <Badge tone={isOn ? 'success' : 'neutral'}>
              {t(`platformSupport.visit.${isOn ? 'on' : 'off'}`)}
            </Badge>
          </li>
        ))}
      </ul>
    </Section>
  );
}
