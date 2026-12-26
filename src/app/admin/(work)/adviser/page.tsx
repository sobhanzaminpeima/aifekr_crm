import type { ReactNode } from 'react';
import { read } from '@/app/admin/run';
import { TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/states';
import { getT } from '@/lib/i18n/server';
import { formatMoney, money } from '@/lib/money';
import { readBriefs } from '@/lib/platform/adviser';
import { isIncident } from '@/lib/platform/operations/watch';
import { requirePlatform } from '@/lib/platform/server';
import { formatNumber } from '@/lib/text/digits';
import { formatDay, type Day } from '@/lib/time';
import { PageHead, When } from '../businesses/parts/shared';
import { one, type Query } from '../businesses/pages';

/** What the adviser found this morning. The page has no button that changes anything. */
export default async function AdviserPage({ searchParams }: { searchParams: Query }) {
  const staff = await requirePlatform('adviser.view');
  const { found } = await read(staff, readBriefs);
  if (!found) return null;
  const t = await getT();
  const { briefs, names } = found;
  const wanted = one((await searchParams).day);
  const brief = briefs.find(({ day }) => day === wanted) ?? briefs[0];
  const head = <PageHead title={t('platformAdviser.brief')} text={t('platformAdviser.text')} />;
  if (!brief) {
    return (
      <div className="grid max-w-3xl gap-8">
        {head}
        <EmptyState title={t('platformAdviser.none')} text={t('platformAdviser.noneText')} />
      </div>
    );
  }
  const list = new Intl.ListFormat(t.locale, { type: 'conjunction' });
  const sum = (id: string, amount: string) =>
    formatMoney(money(BigInt(amount), names.get(id)?.region === 'iran' ? 'IRR' : 'USD'), t);
  const nameOf = (id: string) => {
    const business = names.get(id);
    return business ? (
      <TextLink href={`/admin/businesses/${id}`}>{business.name}</TextLink>
    ) : (
      t('platformAdviser.gone')
    );
  };
  const part = (
    title: string,
    rows: { key: string; head: ReactNode; text: ReactNode }[],
    none: string,
    advice: string,
  ) => (
    <Section title={title}>
      {rows.length === 0 ? (
        <p className="text-secondary">{none}</p>
      ) : (
        <>
          <ul className="divide-y divide-border border-y border-border">
            {rows.map((row) => (
              <li key={row.key} className="grid gap-1 py-3">
                <h3 className="font-medium wrap-anywhere">{row.head}</h3>
                <p className="text-sm text-secondary">{row.text}</p>
              </li>
            ))}
          </ul>
          <p className="max-w-prose">{advice}</p>
        </>
      )}
    </Section>
  );
  const number = (value: number) => formatNumber(value, t.locale);
  return (
    <div className="grid max-w-3xl gap-10">
      {head}
      <p className="font-medium">{formatDay(brief.day as Day, t.locale, 'long')}</p>
      {part(
        t('platformAdviser.leaving'),
        brief.leaving.map(({ id, monthly, reasons }) => ({
          key: id,
          head: nameOf(id),
          text: t('platformAdviser.leavingLine', {
            monthly: sum(id, monthly),
            reasons: list.format(
              reasons.map((reason) => t(`platformOperations.retention.reasons.${reason}`)),
            ),
          }),
        })),
        t('platformAdviser.leavingNone'),
        t('platformAdviser.leavingDo'),
      )}
      {part(
        t('platformAdviser.upgrade'),
        brief.upgrade.map(({ id, what, used, limit }) => ({
          key: id,
          head: nameOf(id),
          text: t(`platformAdviser.${what}`, { used: number(used), limit: number(limit) }),
        })),
        t('platformAdviser.upgradeNone'),
        t('platformAdviser.upgradeDo'),
      )}
      {part(
        t('platformAdviser.costly'),
        brief.costly.map(({ id, cost, monthly }) => ({
          key: id,
          head: nameOf(id),
          text: t('platformAdviser.costlyLine', { cost: sum(id, cost), monthly: sum(id, monthly) }),
        })),
        t('platformAdviser.costlyNone'),
        t('platformAdviser.costlyDo'),
      )}
      {part(
        t('platformAdviser.failing'),
        brief.failing.map(({ key, since }) => ({
          key,
          head: isIncident(key) ? t(`platform.incidents.${key}`) : key,
          text: <When at={new Date(since)} t={t} />,
        })),
        t('platformAdviser.failingNone'),
        t('platformAdviser.failingDo'),
      )}
      {briefs.length > 1 && (
        <Section title={t('platformAdviser.days')}>
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            {briefs
              .filter(({ id }) => id !== brief.id)
              .map(({ id, day }) => (
                <li key={id}>
                  <TextLink href={`/admin/adviser?day=${day}`}>
                    {formatDay(day as Day, t.locale)}
                  </TextLink>
                </li>
              ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
