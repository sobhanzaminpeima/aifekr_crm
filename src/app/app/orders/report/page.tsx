import { notFound } from 'next/navigation';
import { Button, TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { cx } from '@/components/ui/cx';
import { DateRangeField } from '@/components/ui/date/date-range-field';
import { EmptyState } from '@/components/ui/states';
import { Table } from '@/components/ui/table';
import { MoneyText, NumberText } from '@/components/ui/values';
import { databaseNow } from '@/lib/db';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { CURRENCIES, formatMoney } from '@/lib/money';
import { percentText } from '@/lib/shop/catalog';
import { salesReport } from '@/lib/shop/report';
import { formatNumber } from '@/lib/text/digits';
import { addDays, dayIn, formatDay, weekdayName } from '@/lib/time';
import { readPeriod } from '../../audit/period';
import { zoneFor } from '../../deals/work';
import { Head } from '../../products/parts';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { SalesChart } from './chart';

const LENGTHS = { week: 7, month: 30, quarter: 90 } as const;
type Length = keyof typeof LENGTHS;

export default async function SalesReport({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!isForPilot()) notFound();
  const query = await searchParams;
  const t = await getT();
  const text = (name: string) => (typeof query[name] === 'string' ? query[name] : '');
  const { why, found } = await look(async (scope) => {
    const zone = await zoneFor(scope);
    const today = dayIn(await databaseNow(scope.tx), zone);
    const own = readPeriod({ from: text('periodFrom'), to: text('periodTo') }, t.locale, zone);
    const length = (Object.keys(LENGTHS) as Length[]).find((one) => one === query.range) ?? 'week';
    const usual = { from: addDays(today, 1 - LENGTHS[length]), to: today };
    const range = own.range ?? usual;
    const shown = { zone, today, range, chosen: own.range ? null : length };
    try {
      return {
        ...shown,
        isWrong: own.isWrong,
        report: await salesReport(scope, { ...range, zone }),
      };
    } catch (error) {
      if (!(error instanceof AppError) || error.code !== 'shop.invalid') throw error;
      return { ...shown, isWrong: true, report: null };
    }
  });
  if (why) return <Blocked why={why} />;
  const { zone, today, range, chosen, report, isWrong } = found;
  const currency = report?.currency ?? 'IRR';
  const money = (amount: bigint) => <MoneyText value={{ amount, currency }} t={t} />;
  const shown = (amount: bigint) => formatMoney({ amount, currency }, t);
  const days = report?.days ?? [];
  const best = days.reduce((top, one) => (one.amount > top.amount ? one : top), days[0]!);
  const dayName = (day: typeof today) =>
    day === today
      ? t('ui.nav.today')
      : days.length <= 7
        ? weekdayName(day, t.locale)
        : formatDay(day, t.locale);
  // Millions of the unit that people pay with.
  const million = 1_000_000 * (currency === 'IRR' ? 10 : 10 ** CURRENCIES[currency].decimals);
  const margin = report?.margin;
  return (
    <div className="grid min-w-0 max-w-4xl gap-8">
      <Head
        title={t('shop.report.title')}
        back={{ href: '/app/orders', label: t('shop.orders.title') }}
      />
      <div className="grid gap-4">
        <nav aria-label={t('shop.report.range')} className="flex flex-wrap gap-2">
          {(Object.keys(LENGTHS) as Length[]).map((one) => (
            <TextLink
              key={one}
              href={'/app/orders/report?range=' + one}
              aria-current={one === chosen ? 'page' : undefined}
              className={cx(
                'inline-flex min-h-control items-center rounded-md px-3 no-underline',
                one === chosen ? 'bg-accent-soft' : 'text-secondary hover:text-primary',
              )}
            >
              {t(`shop.report.${one}`)}
            </TextLink>
          ))}
        </nav>
        <details open={!chosen || isWrong}>
          <summary className="flex min-h-control cursor-pointer items-center text-sm text-accent">
            {t('shop.report.own')}
          </summary>
          <form action="/app/orders/report" className="flex flex-wrap items-end gap-3 py-2">
            <DateRangeField
              name="period"
              label={t('shop.report.range')}
              zone={zone}
              defaultValue={chosen ? undefined : range}
              error={isWrong ? t('shop.report.tooLong') : undefined}
            />
            <Button type="submit">{t('shop.report.show')}</Button>
          </form>
        </details>
      </div>
      {report && report.orders === 0 ? (
        <EmptyState title={t('shop.report.none')} text={t('shop.report.noneText')} />
      ) : (
        report && (
          <>
            <SalesChart
              key={range.from + range.to}
              measure={t('shop.report.measure')}
              how={t('shop.report.how')}
              conclusion={t('shop.report.conclusion', {
                count: report.orders,
                total: shown(report.amount),
                day: dayName(best.day),
              })}
              points={days.map(({ day, amount }) => ({
                label:
                  days.length <= 7
                    ? dayName(day)
                    : formatDay(day, t.locale).split(' ').slice(0, 2).join(' '),
                value: amount,
                shown: shown(amount),
                short:
                  amount > 0n
                    ? t('shop.report.million', {
                        count: formatNumber(
                          Math.round((Number(amount) / million) * 10) / 10,
                          t.locale,
                        ),
                      })
                    : undefined,
              }))}
            />
            <Section title={t('shop.report.best')}>
              <Table
                caption={t('shop.report.best')}
                rows={report.best}
                rowKey={({ productId }) => productId}
                columns={[
                  {
                    key: 'product',
                    header: t('shop.report.product'),
                    cell: ({ productId, name }) => (
                      <TextLink href={'/app/products/' + productId} className="wrap-anywhere">
                        {name}
                      </TextLink>
                    ),
                  },
                  {
                    key: 'pieces',
                    header: t('shop.report.pieces'),
                    numeric: true,
                    cell: ({ quantity }) => <NumberText value={quantity} t={t} />,
                  },
                  {
                    key: 'amount',
                    header: t('shop.report.amount'),
                    numeric: true,
                    cell: ({ amount }) => money(amount),
                  },
                ]}
              />
            </Section>
            <Section title={t('shop.report.channels')}>
              <Table
                caption={t('shop.report.channels')}
                rows={report.channels}
                rowKey={({ channel }) => channel}
                columns={[
                  {
                    key: 'channel',
                    header: t('shop.report.channel'),
                    cell: ({ channel }) =>
                      t(`shop.orders.channels.${channel as 'manual' | 'telegram' | 'agent'}`),
                  },
                  {
                    key: 'orders',
                    header: t('shop.report.orders'),
                    numeric: true,
                    cell: ({ orders }) => <NumberText value={orders} t={t} />,
                  },
                  {
                    key: 'amount',
                    header: t('shop.report.amount'),
                    numeric: true,
                    cell: ({ amount }) => money(amount),
                  },
                ]}
              />
            </Section>
          </>
        )
      )}
      {report && (
        <Section title={t('shop.report.returns')}>
          <p>
            {report.returns.pieces > 0
              ? t('shop.report.returnsText', {
                  count: report.returns.pieces,
                  amount: shown(report.returns.amount),
                })
              : t('shop.report.returnsNone')}
          </p>
        </Section>
      )}
      {margin && report.orders > 0 && (
        <Section title={t('shop.report.margin')} text={t('shop.report.marginHow')}>
          {margin.revenue > 0n && (
            <p>
              {t('shop.report.marginText', {
                sales: shown(margin.revenue),
                cost: shown(margin.revenue - margin.amount),
                profit: shown(margin.amount),
                percent: percentText((margin.amount * 10_000n) / margin.revenue, t.locale),
              })}
            </p>
          )}
          {margin.unknown > 0 && (
            <p className="text-sm text-secondary">
              {t('shop.report.marginUnknown', { count: margin.unknown })}
            </p>
          )}
        </Section>
      )}
    </div>
  );
}
