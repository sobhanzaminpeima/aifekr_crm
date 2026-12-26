import { notFound } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Section } from '@/components/ui/card';
import { DateField } from '@/components/ui/date/date-field';
import { Form, SubmitButton } from '@/components/ui/form';
import { MoneyField } from '@/components/ui/money-field';
import { Table } from '@/components/ui/table';
import { SelectField, TextField } from '@/components/ui/text-field';
import { Ltr } from '@/components/ui/values';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { formatMoney } from '@/lib/money';
import { percentText } from '@/lib/shop/catalog';
import { currencyOf } from '@/lib/shop/common';
import { discounts } from '@/lib/shop/discounts';
import { readSetting } from '@/lib/shop/setting';
import { formatNumber } from '@/lib/text/digits';
import { addDays, dayIn, formatDay } from '@/lib/time';
import { zoneFor } from '../../deals/work';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { changeDiscount } from '../actions';
import { Head } from '../parts';

export default async function Discounts({
  searchParams,
}: {
  searchParams: Promise<{ done?: string }>;
}) {
  if (!isForPilot()) notFound();
  const { why, found } = await look(async (scope) => ({
    business: scope.businessId,
    rows: await discounts(scope),
    currency: (await readSetting(scope)).currency,
    zone: await zoneFor(scope),
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { rows, business, currency, zone } = found;
  const money = (amount: bigint, of: string) =>
    formatMoney({ amount, currency: currencyOf(of) }, t);
  const day = (at: Date) => formatDay(dayIn(at, zone), t.locale);
  return (
    <div className="grid min-w-0 max-w-4xl gap-8">
      <Head
        title={t('shop.discounts')}
        back={{ href: '/app/products', label: t('shop.products') }}
        done={(await searchParams).done === 'saved' ? t('shop.saved') : null}
      />
      <p className="-mt-5 max-w-prose text-sm text-secondary">{t('shop.discountsText')}</p>
      {rows.length > 0 ? (
        <Table
          caption={t('shop.discounts')}
          rows={rows}
          rowKey={({ id }) => id}
          columns={[
            { key: 'title', header: t('shop.discountTitle'), cell: ({ title }) => title },
            {
              key: 'code',
              header: t('shop.code'),
              cell: ({ code }) => (code ? <Ltr>{code}</Ltr> : t('shop.automatic')),
            },
            {
              key: 'value',
              header: t('shop.value'),
              cell: ({ kind, value, most, minOrder, currency: of }) => (
                <span className="grid gap-0.5">
                  <span>
                    {kind === 'percent' ? percentText(value, t.locale) : money(value, of)}
                    {most !== null && ` · ${t('shop.upTo', { amount: money(most, of) })}`}
                  </span>
                  {minOrder !== null && (
                    <span className="text-xs text-secondary">
                      {t('shop.minOrder')}: {money(minOrder, of)}
                    </span>
                  )}
                </span>
              ),
            },
            {
              key: 'dates',
              header: t('shop.dates'),
              cell: ({ startsAt, endsAt }) =>
                startsAt || endsAt
                  ? [
                      startsAt && t('shop.fromDay', { day: day(startsAt) }),
                      endsAt &&
                        t('shop.untilDay', {
                          day: formatDay(addDays(dayIn(endsAt, zone), -1), t.locale),
                        }),
                    ]
                      .filter(Boolean)
                      .join(' ')
                  : t('shop.always'),
            },
            {
              key: 'used',
              header: t('shop.used'),
              numeric: true,
              cell: ({ used, uses }) =>
                uses === null ? formatNumber(used, t.locale) : t('shop.usedOf', { used, uses }),
            },
            {
              key: 'state',
              header: t('shop.state'),
              cell: ({ id, version, enabled, title }) => (
                <Form action={changeDiscount.bind(null, business, 'switch')}>
                  <input type="hidden" name="id" value={id} />
                  <input type="hidden" name="version" value={version} />
                  <input type="hidden" name="enabled" value={enabled ? 'no' : 'yes'} />
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={enabled ? 'success' : 'neutral'}>
                      {t(enabled ? 'shop.on' : 'shop.off')}
                    </Badge>
                    <SubmitButton variant="quiet">
                      {t(enabled ? 'shop.switchOff' : 'shop.switchOn')}
                      <span className="sr-only">{title}</span>
                    </SubmitButton>
                  </div>
                </Form>
              ),
            },
          ]}
        />
      ) : (
        <div className="grid gap-1 border-y border-border py-6">
          <h2 className="text-md font-medium">{t('shop.discountsEmptyTitle')}</h2>
          <p className="text-sm text-secondary">{t('shop.discountsEmptyText')}</p>
        </div>
      )}
      <div className="max-w-xl">
        <Section title={t('shop.discountAdd')}>
          <Form key={rows.length} action={changeDiscount.bind(null, business, 'add')}>
            <TextField
              name="title"
              label={t('shop.discountTitle')}
              hint={t('shop.discountTitleHint')}
              required
              maxLength={80}
              autoComplete="off"
            />
            <TextField
              name="code"
              kind="code"
              label={t('shop.code')}
              hint={t('shop.codeHint')}
              maxLength={24}
              autoComplete="off"
            />
            <SelectField
              name="kind"
              required
              label={t('shop.kind')}
              options={[
                { value: 'percent', label: t('shop.kindPercent') },
                { value: 'amount', label: t('shop.kindAmount') },
              ]}
            />
            <TextField
              name="value"
              kind="amount"
              label={t('shop.value')}
              hint={t('shop.valueHint')}
              required
              autoComplete="off"
            />
            <MoneyField
              name="most"
              label={t('shop.most')}
              hint={t('shop.mostHint')}
              currency={currency}
            />
            <MoneyField name="minOrder" label={t('shop.minOrder')} currency={currency} />
            <DateField name="startsAt" label={t('shop.starts')} zone={zone} />
            <DateField name="endsAt" label={t('shop.ends')} zone={zone} />
            <TextField
              name="uses"
              kind="number"
              label={t('shop.uses')}
              hint={t('shop.usesHint')}
              autoComplete="off"
            />
            <div>
              <SubmitButton>{t('shop.discountAdd')}</SubmitButton>
            </div>
          </Form>
        </Section>
      </div>
    </div>
  );
}
