import { notFound } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { TextLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { formatMoney, isCurrency, money } from '@/lib/money';
import { leads } from '@/lib/outreach/daily';
import { READY_SCORE } from '@/lib/outreach/policy';
import { formatNumber } from '@/lib/text/digits';
import { Head } from '../../products/parts';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';

export default async function Leads() {
  if (!isForPilot()) notFound();
  const { why, found: rows } = await look((s) => leads(s));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  return (
    <div className="grid max-w-3xl min-w-0 gap-6">
      <div className="grid gap-2">
        <Head
          back={{ href: '/app/agents', label: t('helpers.back') }}
          title={t('helpers.leads.title')}
        />
        <p className="text-secondary">{t('helpers.leads.text')}</p>
      </div>
      {rows.length === 0 ? (
        <EmptyState
          title={t('helpers.leads.none')}
          text={t('helpers.leads.noneText')}
          action={<TextLink href="/app/deals">{t('helpers.leads.add')}</TextLink>}
        />
      ) : (
        <ol className="divide-y divide-border border-y border-border">
          {rows.map((lead) => (
            <li key={lead.dealId} className="grid gap-1.5 py-4">
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <TextLink href={`/app/customers/${lead.contactId}`} className="font-medium">
                  {lead.customer}
                </TextLink>
                {lead.value > 0n && (
                  <span>
                    {formatMoney(
                      money(lead.value, isCurrency(lead.currency) ? lead.currency : 'IRR'),
                      t,
                    )}
                  </span>
                )}
                {lead.score >= READY_SCORE && (
                  <Badge tone="success">{t('helpers.leads.ready')}</Badge>
                )}
              </p>
              <p className="wrap-anywhere">
                {lead.title} · {lead.stage}
              </p>
              <p className="font-medium">{t(`helpers.leads.next.${lead.next}`)}</p>
              <p className="text-sm text-secondary">
                {[
                  t('helpers.leads.score', { score: formatNumber(lead.score, t.locale) }),
                  ...lead.reasons.map((reason) => t(`outreach.why.${reason}`)),
                  lead.heard === null
                    ? t('helpers.leads.never')
                    : lead.heard === 0
                      ? t('helpers.leads.today')
                      : t('helpers.leads.heard', { days: formatNumber(lead.heard, t.locale) }),
                ].join(' · ')}
              </p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
