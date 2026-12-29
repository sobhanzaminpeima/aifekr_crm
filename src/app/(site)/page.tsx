import { Seal } from '@/components/agents/seal';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { getMessages, getT } from '@/lib/i18n/server';
import { SampleSlip } from './sample-slip';

const TEAM = ['responder', 'followup', 'sales', 'finance', 'adviser'] as const;
const CONTROL = ['ask', 'limit', 'leave'] as const;

export default async function LandingPage() {
  const [t, { site }] = await Promise.all([getT(), getMessages()]);
  const start = (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
      <ButtonLink href="/signin" variant="primary">
        {t('site.start')}
      </ButtonLink>
      <TextLink href="/pricing" className="inline-flex min-h-control items-center">
        {t('site.nav.pricing')}
      </TextLink>
    </div>
  );
  return (
    <div className="grid gap-16 lg:gap-24">
      <section className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
        <div className="grid gap-5">
          <h1 className="text-2xl lg:text-3xl">{t('home.heading')}</h1>
          <p className="max-w-prose text-md leading-body text-secondary">{t('home.text')}</p>
          <div className="grid gap-2">
            {start}
            <p className="text-sm text-secondary">{t('site.startNote')}</p>
          </div>
        </div>
        <div className="@container grid min-w-0 gap-4">
          <p className="text-sm text-secondary">{t('site.sample.label')}</p>
          <SampleSlip texts={site.sample} />
        </div>
      </section>

      <section className="grid gap-6">
        <h2 className="text-xl">{t('site.team.title')}</h2>
        <ul className="grid gap-x-12 border-t border-border md:grid-cols-2">
          {TEAM.map((name) => (
            <li key={name} className="flex gap-4 border-b border-border py-5">
              <Seal agent={name} />
              <div className="grid content-start gap-1">
                <h3 className="text-md">{t(`site.team.${name}`)}</h3>
                <p className="text-secondary">{t(`site.team.${name}Text`)}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="grid gap-6">
        <h2 className="text-xl">{t('site.control.title')}</h2>
        <dl className="grid gap-8 md:grid-cols-3">
          {CONTROL.map((name) => (
            <div key={name} className="grid content-start gap-1">
              <dt className="text-md font-bold">{t(`site.control.${name}`)}</dt>
              <dd className="text-secondary">{t(`site.control.${name}Text`)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="grid gap-4 border-t border-border pt-10">
        <h2 className="text-xl">{t('site.last')}</h2>
        {start}
      </section>
    </div>
  );
}
