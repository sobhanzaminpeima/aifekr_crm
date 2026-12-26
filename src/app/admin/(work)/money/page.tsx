import type { ReactNode } from 'react';
import { read } from '@/app/admin/run';
import { currencyOf, Sum, titleOf } from '@/app/app/settings/plan/parts';
import { Chart } from '@/components/report/chart';
import { Badge } from '@/components/ui/badge';
import { TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { Table, type Column } from '@/components/ui/table';
import { TextField } from '@/components/ui/text-field';
import { Ltr, NumberText } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import type { Translate } from '@/lib/i18n/translate';
import { formatMoney, money } from '@/lib/money';
import { mayPlatform } from '@/lib/platform/actions';
import { readMoney, type MoneyPage as Found } from '@/lib/platform/money';
import { requirePlatform } from '@/lib/platform/server';
import type { StaffSession } from '@/lib/platform/session';
import { formatNumber, localDigits } from '@/lib/text/digits';
import { calendarOf, monthName } from '@/lib/time';
import { PageHead, planName, ProvedDialog, ReasonField, When } from '../businesses/parts/shared';
import { askRefund, confirm, refuse, returned } from './actions';

const HERE = '/admin/money';
type Props = { found: Found; t: Translate; staff: StaffSession };
type Sums = Found['monthly'];

const Sums = ({ rows, t }: { rows: Sums; t: Translate }) =>
  rows.length === 0 ? (
    <NumberText value={0} t={t} />
  ) : (
    rows.map(({ currency, amount }) => (
      <span key={currency} className="block">
        <Sum amount={amount} currency={currency} t={t} />
      </span>
    ))
  );

const Fact = ({ label, children, note }: { label: string; children: ReactNode; note?: string }) => (
  <div className="grid content-start gap-1 border-t border-border pt-3">
    <dt className="text-sm text-secondary">{label}</dt>
    <dd className="text-md font-bold">{children}</dd>
    {note && <dd className="text-sm text-secondary">{note}</dd>}
  </div>
);

const Name = ({ id, name, staff }: { id: string; name: string; staff: StaffSession }) =>
  mayPlatform(staff.role, 'business.view') ? (
    <TextLink href={`/admin/businesses/${id}`}>{name}</TextLink>
  ) : (
    name
  );
const None = ({ t }: { t: Translate }) => (
  <p className="text-sm text-secondary">{t('platformMoney.none')}</p>
);

function Waiting({ found, t, staff }: Props) {
  const text = (key: 'yes' | 'no') => t(`platformMoney.waiting.${key}`);
  if (found.waiting.length === 0) return <None t={t} />;
  return (
    <ul className="divide-y divide-border border-y border-border">
      {found.waiting.map((row) => {
        const { id, business, amount, currency, method, reference, receipt, note } = row;
        const { name } = business;
        const code = method === 'transfer' ? (receipt ?? reference) : reference;
        return (
          <li key={id} className="grid gap-3 py-4 text-sm">
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="text-md font-medium wrap-anywhere">
                <Name id={business.id} name={name} staff={staff} />
              </span>
              <span className="text-md">
                <Sum amount={amount} currency={currency} t={t} />
              </span>
              <Badge>{t(`platformMoney.waiting.${method as 'transfer'}`)}</Badge>
            </p>
            <p className="flex flex-wrap gap-x-6 gap-y-1 text-secondary">
              <span>{titleOf({ title: row.invoice.title, kind: 'plan' }, t)}</span>
              {code && (
                <span>
                  {t('platformMoney.waiting.code')}: <Ltr>{code}</Ltr>
                </span>
              )}
              <When at={row.createdAt} t={t} />
            </p>
            {note && <p className="wrap-anywhere">{note}</p>}
            {row.invoice.status !== 'open' && (
              <p className="text-warning">{t('platformMoney.waiting.closed')}</p>
            )}
            <div className="flex flex-wrap gap-3">
              <ProvedDialog
                staff={staff}
                here={HERE}
                label={text('yes')}
                fullLabel={`${text('yes')}: ${name}`}
                title={t('platformMoney.waiting.yesTitle', { name })}
                text={t('platformMoney.waiting.yesText')}
                submit={text('yes')}
                done={t('platformMoney.waiting.yesDone')}
                action={confirm.bind(null, id)}
              >
                <TextField
                  name="receipt"
                  kind="code"
                  label={t('platformMoney.waiting.receipt')}
                  hint={t('platformMoney.waiting.receiptHint')}
                  maxLength={100}
                />
              </ProvedDialog>
              <ProvedDialog
                staff={staff}
                here={HERE}
                variant="quiet"
                label={text('no')}
                fullLabel={`${text('no')}: ${name}`}
                title={t('platformMoney.waiting.noTitle', { name })}
                text={t('platformMoney.waiting.noText')}
                submit={text('no')}
                done={t('platformMoney.waiting.noDone')}
                action={refuse.bind(null, id)}
              >
                <ReasonField t={t} />
              </ProvedDialog>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Refunds({ found, t, staff }: Props) {
  if (found.refunds.length === 0) return <None t={t} />;
  return (
    <ul className="divide-y divide-border border-y border-border">
      {found.refunds.map((row) => {
        const { id, business, step } = row;
        const { name } = business;
        return (
          <li key={id} className="grid gap-3 py-4 text-sm">
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="text-md font-medium wrap-anywhere">
                <Name id={business.id} name={name} staff={staff} />
              </span>
              <span className="text-md">
                <Sum amount={row.total} currency={row.currency} t={t} />
              </span>
            </p>
            <p className="flex flex-wrap gap-x-6 gap-y-1 text-secondary">
              <span>
                {row.key.startsWith('back:')
                  ? t('platformMoney.refunds.twice')
                  : t('platformMoney.refunds.source', {
                      number: localDigits(row.source?.number ?? 0, t.locale),
                    })}
              </span>
              <When at={row.createdAt} t={t} />
            </p>
            {step === 'waiting' && <p>{t('platformMoney.refunds.waits')}</p>}
            {step === 'needed' && (
              <div>
                <ProvedDialog
                  staff={staff}
                  here={HERE}
                  label={t('platformMoney.refunds.ask')}
                  title={t('platformMoney.refunds.ask')}
                  text={t('platformMoney.refunds.askText')}
                  submit={t('platformMoney.refunds.ask')}
                  done={t('platformMoney.refunds.asked')}
                  action={askRefund.bind(null, id)}
                >
                  <ReasonField t={t} hint={t('platformBusiness.status.askHint')} />
                </ProvedDialog>
              </div>
            )}
            {step === 'free' && (
              <div>
                <ProvedDialog
                  staff={staff}
                  here={HERE}
                  label={t('platformMoney.refunds.do')}
                  fullLabel={`${t('platformMoney.refunds.do')}: ${name}`}
                  title={t('platformMoney.refunds.title2', { name })}
                  submit={t('platformMoney.refunds.do')}
                  done={t('platformMoney.refunds.done')}
                  action={returned.bind(null, id)}
                >
                  <TextField
                    name="trace"
                    kind="code"
                    label={t('platformMoney.refunds.trace')}
                    maxLength={100}
                    required
                  />
                </ProvedDialog>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default async function MoneyPage() {
  const staff = await requirePlatform('money.view');
  const { found } = await read(staff, readMoney);
  if (!found) return null;
  const t = await getT();
  const { monthly, got, churn, lost, overdue, costs, trend } = found;
  const currencies = [...new Set(trend.flatMap(({ sums }) => sums.map((one) => one.currency)))];
  const all = { found, t, staff };
  const business = <Row extends { businessId: string; name: string }>(): Column<Row> => ({
    key: 'name',
    header: t('platformMoney.business'),
    cell: ({ businessId, name }) => <Name id={businessId} name={name} staff={staff} />,
  });
  const rial = (amount: bigint) => <Sum amount={amount} currency="IRR" t={t} />;
  return (
    <div className="grid max-w-4xl min-w-0 gap-10">
      <PageHead
        title={t('platformMoney.title')}
        text={t('platformMoney.text')}
        actions={
          <TextLink href="/admin/money/sale" className="inline-flex min-h-control items-center">
            {t('platformMoney.sale.link')}
          </TextLink>
        }
      />
      <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
        <Fact
          label={t('platformMoney.monthly')}
          note={t('platformMoney.customers', { count: found.customers })}
        >
          <Sums rows={monthly} t={t} />
        </Fact>
        <Fact label={t('platformMoney.got')}>
          <Sums rows={got} t={t} />
        </Fact>
        <Fact
          label={t('platformMoney.churn')}
          note={churn
            .filter(({ percent }) => percent !== null)
            .map(({ percent }) =>
              t('platformMoney.churnOf', { percent: formatNumber(percent!, t.locale) }),
            )
            .join(' ')}
        >
          {t('platformMoney.lost', { count: lost })}
        </Fact>
        <Fact label={t('platformMoney.late')}>
          {t('platformMoney.lost', { count: overdue.length })}
        </Fact>
      </dl>

      <Section title={t('platformMoney.waiting.title')} text={t('platformMoney.waiting.text')}>
        <Waiting {...all} />
      </Section>
      <Section title={t('platformMoney.refunds.title')} text={t('platformMoney.refunds.text')}>
        <Refunds {...all} />
      </Section>

      <Section title={t('platformMoney.overdue.title')}>
        {overdue.length === 0 ? (
          <None t={t} />
        ) : (
          <Table
            caption={t('platformMoney.overdue.title')}
            rows={overdue}
            rowKey={({ businessId }) => businessId}
            columns={[
              business(),
              {
                key: 'plan',
                header: t('platformMoney.overdue.plan'),
                cell: ({ plan }) => planName(t, plan),
              },
              {
                key: 'since',
                header: t('platformMoney.overdue.since'),
                cell: ({ endsAt }) => (endsAt ? <When at={endsAt} t={t} day /> : '—'),
              },
              {
                key: 'until',
                header: t('platformMoney.overdue.until'),
                cell: ({ graceUntil }) => (graceUntil ? <When at={graceUntil} t={t} day /> : '—'),
              },
              {
                key: 'amount',
                header: t('platformMoney.waiting.amount'),
                numeric: true,
                cell: ({ amount, currency }) => <Sum amount={amount} currency={currency} t={t} />,
              },
            ]}
          />
        )}
      </Section>

      {currencies.map((currency) => {
        const points = trend.map(({ month, sums }) => {
          const amount = sums.find((one) => one.currency === currency)?.amount ?? 0n;
          return {
            label: monthName(month, t.locale, calendarOf('fa')),
            value: amount,
            shown: formatMoney(money(amount, currencyOf(currency)), t),
          };
        });
        return (
          <Chart
            key={currency}
            conclusion={t('platformMoney.trendSays', { amount: points.at(-1)!.shown })}
            measure={t('platformMoney.trend', {
              currency: currency === 'IRR' ? t('platformBusiness.plans.toman') : currency,
            })}
            points={points}
            how={t('platformMoney.how')}
          />
        );
      })}

      <Section title={t('platformMoney.costs.title')} text={t('platformMoney.costs.text')}>
        {costs.length === 0 ? (
          <None t={t} />
        ) : (
          <Table
            caption={t('platformMoney.costs.title')}
            rows={costs}
            rowKey={({ businessId }) => businessId}
            columns={[
              business(),
              {
                key: 'runs',
                header: t('platformMoney.costs.runs'),
                numeric: true,
                cell: ({ runs }) => <NumberText value={runs} t={t} />,
              },
              {
                key: 'units',
                header: t('platformMoney.costs.units'),
                numeric: true,
                cell: ({ units }) => <NumberText value={units} t={t} />,
              },
              {
                key: 'cost',
                header: t('platformMoney.costs.cost'),
                numeric: true,
                cell: ({ cost }) => rial(cost),
              },
              {
                key: 'income',
                header: t('platformMoney.costs.income'),
                numeric: true,
                cell: ({ income }) => rial(income),
              },
              {
                key: 'margin',
                header: t('platformMoney.costs.margin'),
                numeric: true,
                cell: ({ margin }) => rial(margin),
              },
            ]}
          />
        )}
      </Section>
    </div>
  );
}
