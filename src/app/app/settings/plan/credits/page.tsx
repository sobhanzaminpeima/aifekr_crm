import { Badge } from '@/components/ui/badge';
import { TextLink } from '@/components/ui/button';
import { Card, Section } from '@/components/ui/card';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { DateText } from '@/components/ui/values';
import { allows } from '@/lib/access';
import { billingOverview } from '@/lib/billing/plan';
import { placeOfBusiness } from '@/lib/billing/rules';
import { usesOf } from '@/lib/billing/usage';
import { balanceOf, walletLines } from '@/lib/billing/wallet';
import { agents } from '@/lib/agents/actions';
import { getT } from '@/lib/i18n/server';
import type { Translate } from '@/lib/i18n/translate';
import { formatNumber } from '@/lib/text/digits';
import { summary } from '../../../invoices/parts';
import { Head } from '../../../products/parts';
import { Blocked } from '../../blocked';
import { look } from '../../work';
import { buy, object } from '../actions';
import { Sum } from '../parts';
import { PLAN } from '../work';

type Line = Awaited<ReturnType<typeof walletLines>>['rows'][number];
const WORK = ['lead', 'sent', 'collected'] as const;
/** «دستیار فروش · یک مشتری آماده‌ی خرید پیدا کرد» */
function whatOf({ kind, credit }: Line, t: Translate): string {
  const line = t(`billing.credit.kinds.${kind as 'charge'}`);
  if (!credit) return line;
  const work = WORK.find((one) => one === credit.kind) ?? 'resolved';
  const agent = t(`agents.${agents.catch('responder').parse(credit.agent)}`);
  const said = `${agent} · ${t(`billing.credit.work.${work}`)}`;
  return kind === 'charge' ? said : `${line} · ${said}`;
}

export default async function Credits({
  searchParams,
}: {
  searchParams: Promise<{ before?: string | string[] }>;
}) {
  const before = String((await searchParams).before ?? '');
  const { why, found } = await look(async (s, { access }) => {
    const { items } = await billingOverview(s);
    return {
      business: s.businessId,
      items,
      uses: await usesOf(s),
      balance: await balanceOf(s),
      lines: await walletLines(s, before),
      place: await placeOfBusiness(s),
      mayBuy: allows(access, 'subscription.change'),
    };
  });
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, items, uses, balance, lines, place, mayBuy } = found;
  const share = uses.find(({ name }) => name === 'credits')!;
  const number = (value: number) => <bdi>{formatNumber(value, t.locale)}</bdi>;
  const isEmpty = !balance.isOpen && balance.included <= 0 && balance.bought <= 0;
  const isLow = !isEmpty && share.limit !== null && share.count * 10 >= share.limit * 8;
  return (
    <div className="grid max-w-3xl min-w-0 gap-10">
      <div className="grid gap-3">
        <Head
          back={{ href: PLAN, label: t('billing.choose.back') }}
          title={t('billing.credit.title')}
        />
        <p className="max-w-prose text-secondary">{t('billing.credit.text')}</p>
        <dl className="grid max-w-md gap-2">
          {balance.isOpen ? (
            <p>{t('billing.credit.noLimit')}</p>
          ) : (
            <div className="flex justify-between gap-3">
              <dt>{t('billing.credit.included')}</dt>
              <dd className="font-bold">{number(Math.max(0, balance.included))}</dd>
            </div>
          )}
          <div className="flex justify-between gap-3">
            <dt>{t('billing.credit.bought')}</dt>
            <dd className="font-bold">{number(balance.bought)}</dd>
          </div>
        </dl>
        {(isEmpty || isLow) && (
          <p role="status" className="rounded-md bg-warning-soft px-4 py-3 text-sm text-warning">
            {t(isEmpty ? 'billing.credit.empty' : 'billing.credit.low')}
          </p>
        )}
      </div>
      {mayBuy && items.length > 0 && (
        <Section title={t('billing.credit.buy')} text={t('billing.credit.buyText')}>
          <ul className="grid gap-4 sm:grid-cols-3">
            {items.map((item) => {
              const name = t.locale === 'fa' ? item.nameFa : item.nameEn;
              return (
                <li key={item.id} className="grid">
                  <Card className="grid content-between gap-3">
                    <div>
                      <h3 className="font-bold">{name}</h3>
                      <p>
                        <Sum amount={item.amount} currency={item.currency} t={t} />
                      </p>
                    </div>
                    <Form action={buy.bind(null, business, item.id)}>
                      <SubmitButton variant="secondary">
                        {t('billing.credit.order')}
                        <span className="sr-only"> {name}</span>
                      </SubmitButton>
                    </Form>
                  </Card>
                </li>
              );
            })}
          </ul>
        </Section>
      )}
      <Section title={t('billing.credit.lines')}>
        {lines.rows.length === 0 && (
          <p className="text-sm text-secondary">{t('billing.credit.none')}</p>
        )}
        <ul className="divide-y divide-border border-y border-border empty:hidden">
          {lines.rows.map((line) => {
            const objection = line.kind === 'charge' ? line.credit?.disputes[0] : undefined;
            return (
              <li key={line.id} className="grid gap-1 py-3">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <span className="min-w-0 wrap-anywhere">{whatOf(line, t)}</span>
                  <span className="flex gap-4">
                    <span className="text-sm text-secondary">
                      <DateText
                        value={line.createdAt}
                        zone={place.zone}
                        calendar={place.calendar}
                        t={t}
                        withTime
                      />
                    </span>
                    <bdi dir="ltr" className="font-medium tabular-nums">
                      {line.units > 0 ? '+' : '−'}
                      {formatNumber(Math.abs(line.units), t.locale)}
                    </bdi>
                  </span>
                </div>
                {objection && (
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <Badge
                      tone={
                        objection.status === 'accepted'
                          ? 'success'
                          : objection.status === 'open'
                            ? 'info'
                            : 'neutral'
                      }
                    >
                      {t(`billing.credit.disputes.${objection.status as 'open'}`)}
                    </Badge>
                    {objection.answer && (
                      <span>{t('billing.credit.answer', { text: objection.answer })}</span>
                    )}
                  </p>
                )}
                {mayBuy && line.kind === 'charge' && line.credit && !objection && (
                  <details>
                    <summary className={summary + ' text-sm'}>
                      {t('billing.credit.dispute')}
                    </summary>
                    <Form
                      action={object.bind(null, business, line.credit.id)}
                      className="max-w-md py-3"
                    >
                      <TextField
                        name="reason"
                        label={t('billing.credit.why')}
                        required
                        maxLength={500}
                      />
                      <div>
                        <SubmitButton>{t('billing.credit.send')}</SubmitButton>
                      </div>
                    </Form>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
        {lines.next && (
          <p>
            <TextLink href={`${PLAN}/credits?before=${lines.next}`}>
              {t('billing.credit.more')}
            </TextLink>
          </p>
        )}
      </Section>
    </div>
  );
}
