import type { ReactNode } from 'react';
import { read } from '@/app/admin/run';
import { Badge } from '@/components/ui/badge';
import { TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/states';
import { NumberText } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import { formatMoney, money } from '@/lib/money';
import { mayPlatform } from '@/lib/platform/actions';
import { readHome, type NeedName } from '@/lib/platform/home';
import { requireStaff } from '@/lib/platform/server';
import { formatNumber } from '@/lib/text/digits';
import { Facts } from './businesses/parts/shared';
import { adminMenuOf } from './menu';
import { sumsText } from './retention/texts';

const PLACES: Record<NeedName, `/admin/${string}`> = {
  incidents: '/admin/health',
  approvals: '/admin/approvals',
  payments: '/admin/money',
  reseller_payments: '/admin/resellers',
  refunds: '/admin/money',
  overdue: '/admin/money',
  messages: '/admin/messages',
  care: '/admin/retention',
  disputes: '/admin/disputes',
  resellers: '/admin/resellers',
  erasures: '/admin/erasures',
  trials: '/admin/businesses',
};

/** The start of /admin: first what needs somebody, then the numbers, then where to go. */
export default async function AdminHomePage() {
  const staff = await requireStaff();
  const { found } = await read(staff, readHome);
  const t = await getT();
  const groups = adminMenuOf(t, staff.role).filter(({ label }) => label);
  const facts: (readonly [string, ReactNode])[] = [];
  const add = (label: string, value: ReactNode) => facts.push([label, value]);
  if (found?.money) {
    const { monthly, got, margin, aiCost } = found.money;
    const rials = (amount: bigint) => formatMoney(money(amount, 'IRR'), t);
    add(t('platform.home.monthly'), sumsText(t, monthly));
    add(t('platform.home.got'), sumsText(t, got));
    add(t('platform.home.aiCost'), rials(aiCost));
    add(t('platform.home.margin'), rials(margin));
  }
  if (found?.people) {
    const { fresh, gone, risk, known } = found.people;
    add(t('platform.home.fresh'), <NumberText value={fresh} t={t} />);
    add(t('platform.home.gone'), <NumberText value={gone} t={t} />);
    add(
      t('platform.home.risk'),
      t('platform.home.riskOf', {
        count: formatNumber(risk, t.locale),
        known: formatNumber(known, t.locale),
      }),
    );
  }
  if (found && found.isWell !== null) {
    add(
      t('platform.home.health'),
      <Badge tone={found.isWell ? 'success' : 'danger'}>
        {t(found.isWell ? 'platform.home.well' : 'platform.home.unwell')}
      </Badge>,
    );
  }
  return (
    <div className="grid max-w-4xl gap-10">
      <h1 className="text-xl">{t('platform.home.title')}</h1>
      {found && (
        <Section title={t('platform.home.needs')}>
          {found.needs.length === 0 ? (
            <p className="text-secondary">{t('platform.home.calm')}</p>
          ) : (
            <ul className="divide-y divide-border border-y border-border">
              {found.needs.map(({ name, count }) => (
                <li key={name} className="flex min-h-control items-center py-1">
                  <TextLink href={PLACES[name]}>
                    {t(`platform.home.need.${name}`, { count })}
                  </TextLink>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}
      {facts.length > 0 && (
        <Section title={t('platform.home.numbers')}>
          <Facts rows={facts} />
          {mayPlatform(staff.role, 'adviser.view') && (
            <p>
              <TextLink href="/admin/adviser">{t('platform.home.adviser')}</TextLink>
            </p>
          )}
        </Section>
      )}
      <Section title={t('platform.home.sections')}>
        {groups.length === 0 && (
          <EmptyState title={t('platform.home.noneTitle')} text={t('platform.home.noneText')} />
        )}
        <div className="grid gap-6 sm:grid-cols-3">
          {groups.map(({ label, items }) => (
            <div key={label} className="grid content-start gap-2">
              <h3 className="font-medium">{label}</h3>
              <ul className="grid">
                {items.map((item) => (
                  <li key={item.href} className="flex min-h-control items-center">
                    <TextLink href={item.href}>{item.label}</TextLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}
