import { notFound } from 'next/navigation';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { DateText } from '@/components/ui/values';
import { automations } from '@/lib/automation';
import { placeOfBusiness } from '@/lib/billing/rules';
import { EVENT_TYPES } from '@/lib/events';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { formatNumber } from '@/lib/text/digits';
import { ActButton } from '../account/parts/act-button';
import { Head } from '../products/parts';
import { Blocked } from '../settings/blocked';
import { look } from '../settings/work';
import { turn } from './actions';
import { RECIPES, recipe } from './recipes';
import { StateBadge } from './state-badge';
import { eventText } from './words';
import { LIST } from './work';

export default async function Automations({
  searchParams,
}: {
  searchParams: Promise<{ done?: string }>;
}) {
  if (!isForPilot()) notFound();
  const { done } = await searchParams;
  const { why, found } = await look(async (s, { modules }) => ({
    business: s.businessId,
    modules,
    place: await placeOfBusiness(s),
    all: await automations(s),
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, modules, all, place } = found;
  const { rows, limit } = all;
  const number = (value: number) => formatNumber(value, t.locale);
  const ready = RECIPES.filter((name) => {
    const { module: needs } =
      EVENT_TYPES[recipe(t, name, place.region === 'iran' ? 'IRR' : 'USD').trigger];
    return needs === null || modules.has(needs);
  });
  return (
    <div className="grid max-w-3xl min-w-0 gap-8">
      <div className="grid gap-2">
        <Head
          title={t('automation.title')}
          done={(done === 'removed' && t('automation.removed')) || null}
        >
          {rows.length > 0 && (
            <ButtonLink href={`${LIST}/new`} variant="primary">
              {t('automation.add')}
            </ButtonLink>
          )}
        </Head>
        <p className="text-secondary">{t('automation.text')}</p>
        {rows.length > 0 && (
          <p className="text-sm text-secondary">
            {limit === null
              ? t('automation.usedFree', { on: number(all.on) })
              : t('automation.used', { on: number(all.on), limit: number(limit) })}
          </p>
        )}
      </div>
      {rows.length === 0 ? (
        <div className="grid gap-1">
          <h2 className="text-lg">{t('automation.emptyTitle')}</h2>
          <p className="text-secondary">{t('automation.emptyText')}</p>
        </div>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {rows.map((row) => {
            const { id, version, name, status } = row;
            const [run] = row.runs;
            return (
              <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div className="grid min-w-0 gap-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <TextLink href={`${LIST}/${id}`} className="font-medium wrap-anywhere">
                      {name}
                    </TextLink>
                    <StateBadge status={status} t={t} />
                  </p>
                  <p className="text-sm text-secondary">
                    {t('automation.when')} {eventText(t, row.trigger)}
                  </p>
                  <p className="text-sm text-secondary">
                    {t('automation.lastRun')}:{' '}
                    {run ? (
                      <DateText
                        value={run.createdAt}
                        zone={place.zone}
                        calendar={place.calendar}
                        withTime
                        t={t}
                      />
                    ) : (
                      t('automation.never')
                    )}
                  </p>
                </div>
                <ActButton
                  variant={status === 'on' ? 'quiet' : 'secondary'}
                  label={t(status === 'on' ? 'automation.off' : 'automation.on')}
                  fullLabel={`${t(status === 'on' ? 'automation.off' : 'automation.on')}: ${name}`}
                  action={turn.bind(null, business, { id, version }, status !== 'on')}
                />
              </li>
            );
          })}
        </ul>
      )}
      <Section title={t('automation.ready')}>
        <ul className="divide-y divide-border border-y border-border">
          {ready.map((name) => (
            <li key={name} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="grid min-w-0 flex-1 basis-60 gap-1">
                <h3 className="font-medium">{t(`automation.recipes.${name}.name`)}</h3>
                <p className="text-sm text-secondary">{t(`automation.recipes.${name}.text`)}</p>
              </div>
              <ButtonLink
                href={`${LIST}/new?from=${name}`}
                aria-label={`${t('automation.use')}: ${t(`automation.recipes.${name}.name`)}`}
              >
                {t('automation.use')}
              </ButtonLink>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
