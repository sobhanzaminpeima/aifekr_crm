import type { Metadata } from 'next';
import { contentsOf } from '@/app/app/settings/plan/parts';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { getT } from '@/lib/i18n/server';
import { formatMoney } from '@/lib/money';
import { publicOffers } from '@/lib/plans/overview';
import { formatNumber } from '@/lib/text/digits';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: `${t('site.pricing.title')} · ${t('app.name')}` };
}

const REGIONS = ['iran', 'international'] as const;

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ region?: string | string[] }>;
}) {
  const t = await getT();
  const asked = (await searchParams).region;
  const region =
    REGIONS.find((one) => one === asked) ?? (t.locale === 'fa' ? 'iran' : 'international');
  const { plans, items, rules } = await publicOffers(region);
  const nameOf = (one: { nameFa: string; nameEn: string }) =>
    t.locale === 'fa' ? one.nameFa : one.nameEn;
  const days = (count: number) => ({ days: formatNumber(count, t.locale) });
  const good = [
    t('site.pricing.trial', days(rules.trialDays)),
    ...(rules.refundDays > 0 ? [t('site.pricing.refund', days(rules.refundDays))] : []),
    t('site.pricing.grace', days(rules.graceDays)),
    t('site.pricing.cancel'),
  ];
  return (
    <div className="grid gap-12">
      <header className="grid gap-3">
        <h1 className="text-2xl">{t('site.pricing.title')}</h1>
        <p className="max-w-prose text-secondary">{t('site.pricing.text')}</p>
        <nav aria-label={t('site.pricing.region')} className="flex flex-wrap gap-x-6">
          {REGIONS.map((one) => (
            <TextLink
              key={one}
              href={`/pricing?region=${one}`}
              aria-current={one === region ? 'page' : undefined}
              className="inline-flex min-h-control items-center aria-[current=page]:font-bold aria-[current=page]:text-primary"
            >
              {t(`site.pricing.${one}`)}
            </TextLink>
          ))}
        </nav>
      </header>

      <ul className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-4">
        {plans.map((plan) => {
          const { month, year } = plan;
          const isFree = month?.amount === 0n;
          const main = month ?? year;
          return (
            <li key={plan.id} className="grid content-start gap-4 border-t border-border py-6">
              <div className="grid gap-1">
                <h2 className="text-lg">{nameOf(plan)}</h2>
                {!main && <p>{t('site.pricing.askUs')}</p>}
                {isFree && nameOf(plan) !== t('site.pricing.free') && (
                  <p className="text-xl font-bold">{t('site.pricing.free')}</p>
                )}
                {main && !isFree && (
                  <p>
                    <span className="text-xl font-bold">{formatMoney(main, t)}</span>{' '}
                    {t(month ? 'site.pricing.perMonth' : 'site.pricing.perYear')}
                  </p>
                )}
                {month && year && !isFree && (
                  <p className="text-sm text-secondary">
                    {t('site.pricing.or', { price: formatMoney(year, t) })}
                  </p>
                )}
              </div>
              <ul className="list-disc ps-5 text-secondary">
                {contentsOf(t, plan).map((one) => (
                  <li key={one}>{one}</li>
                ))}
              </ul>
              {main && (
                <div>
                  <ButtonLink href="/signin" variant={isFree ? 'primary' : 'secondary'}>
                    {t('site.pricing.choose', { plan: nameOf(plan) })}
                  </ButtonLink>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {items.length > 0 && (
        <section className="grid gap-3">
          <h2 className="text-lg">{t('site.pricing.credits')}</h2>
          <p className="max-w-prose text-secondary">{t('site.pricing.creditsText')}</p>
          <dl className="max-w-md divide-y divide-border border-y border-border">
            {items.map((item) => (
              <div key={item.id} className="flex justify-between gap-4 py-3">
                <dt>{nameOf(item)}</dt>
                <dd className="font-medium">{formatMoney(item.price, t)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <section className="grid gap-3">
        <h2 className="text-lg">{t('site.pricing.good')}</h2>
        <ul className="grid list-disc gap-1 ps-5">
          {good.map((one) => (
            <li key={one}>{one}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
