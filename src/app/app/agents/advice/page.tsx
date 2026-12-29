import { notFound } from 'next/navigation';
import { ActButton } from '@/app/app/account/parts/act-button';
import { TextLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { DateText } from '@/components/ui/values';
import { placeOfBusiness } from '@/lib/billing/rules';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import type { MessageKey, Translate } from '@/lib/i18n/translate';
import { formatMoney, isCurrency, money } from '@/lib/money';
import { advices, type AdviceKind } from '@/lib/outreach/adviser';
import { settingsOf } from '@/lib/outreach/settings';
import { formatNumber } from '@/lib/text/digits';
import { summary } from '../../invoices/parts';
import { Head } from '../../products/parts';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { decideAdvice } from '../helper-actions';

const AMOUNTS = ['amount', 'effect', 'now', 'before'];
/** Where a matter without a ready action is looked at. */
const PLACES: Record<AdviceKind, string> = {
  late_money: '/app/invoices',
  big_deal: '/app/agents/leads',
  no_answer: '/app/inbox',
  low_stock: '/app/products',
  sales_down: '/app/reports',
};

/** The sentences of one piece of advice. Amounts and numbers get their form here. */
function wordsOf(t: Translate, kind: AdviceKind, data: Record<string, string>) {
  const currency = data.currency && isCurrency(data.currency) ? data.currency : 'IRR';
  const values = Object.fromEntries(
    Object.entries(data).map(([name, value]) => [
      name,
      !/^\d+$/.test(value) || name === 'name'
        ? value
        : AMOUNTS.includes(name)
          ? formatMoney(money(BigInt(value), currency), t)
          : formatNumber(BigInt(value), t.locale),
    ]),
  );
  const say = t as unknown as (key: MessageKey, values: Record<string, string>) => string;
  return (part: 'title' | 'why' | 'effect' | 'does') =>
    say(`helpers.advice.kinds.${kind}.${part}` as MessageKey, values);
}

export default async function Advice() {
  if (!isForPilot()) notFound();
  const { why, found } = await look(async (s) => ({
    business: s.businessId,
    rows: await advices(s),
    place: await placeOfBusiness(s),
    isOn: (await settingsOf(s, 'adviser')).on,
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, rows, place, isOn } = found;
  const open = rows.filter(({ state }) => state === 'open');
  const before = rows.filter(({ state }) => state !== 'open');
  return (
    <div className="grid max-w-2xl min-w-0 gap-6">
      <div className="grid gap-2">
        <Head
          back={{ href: '/app/agents', label: t('helpers.back') }}
          title={t('helpers.advice.title')}
        />
        <p className="text-secondary">{t('helpers.advice.text')}</p>
        {!isOn && (
          <p>
            {t('helpers.advice.off')}{' '}
            <TextLink href="/app/agents/settings">{t('helpers.settings.title')}</TextLink>
          </p>
        )}
      </div>
      {open.length === 0 ? (
        <EmptyState title={t('helpers.advice.none')} text={t('helpers.advice.noneText')} />
      ) : (
        <ul className="grid gap-4">
          {open.map((row) => {
            const say = wordsOf(t, row.kind, row.data);
            const canDo = row.payload !== null;
            const parts = [
              ['why', say('why')],
              ['effect', say('effect')],
              ...(canDo ? [['does', say('does')] as const] : []),
            ] as const;
            return (
              <li
                key={row.id}
                className="grid gap-4 rounded-lg border border-border bg-surface p-4 sm:p-5"
              >
                <h2 className="text-lg wrap-anywhere">{say('title')}</h2>
                <dl className="grid gap-3">
                  {parts.map(([name, text]) => (
                    <div key={name} className="grid gap-0.5">
                      <dt className="text-sm text-secondary">{t(`helpers.advice.${name}`)}</dt>
                      <dd className="wrap-anywhere">{text}</dd>
                    </div>
                  ))}
                </dl>
                <div className="flex flex-wrap items-center gap-3">
                  {canDo && (
                    <ActButton
                      variant="primary"
                      label={t('helpers.advice.yes')}
                      fullLabel={`${t('helpers.advice.yes')}: ${say('title')}`}
                      action={decideAdvice.bind(null, business, row.id, row.version, true)}
                    />
                  )}
                  <TextLink
                    href={PLACES[row.kind]}
                    className="inline-flex min-h-control items-center"
                  >
                    {t('helpers.advice.open')}
                  </TextLink>
                  <ActButton
                    variant="quiet"
                    label={t('helpers.advice.no')}
                    fullLabel={`${t('helpers.advice.no')}: ${say('title')}`}
                    action={decideAdvice.bind(null, business, row.id, row.version, false)}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {before.length > 0 && (
        <details>
          <summary className={summary}>{t('helpers.advice.before')}</summary>
          <ul className="divide-y divide-border border-y border-border text-sm">
            {before.map((row) => (
              <li key={row.id} className="grid gap-0.5 py-3">
                <span className="wrap-anywhere">{wordsOf(t, row.kind, row.data)('title')}</span>
                <span className="text-secondary">
                  {t(`helpers.advice.states.${row.state as 'done'}`)} ·{' '}
                  <DateText
                    value={row.createdAt}
                    zone={place.zone}
                    calendar={place.calendar}
                    t={t}
                  />
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
