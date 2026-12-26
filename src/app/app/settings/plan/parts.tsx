import { Badge, type BadgeTone } from '@/components/ui/badge';
import { TextLink } from '@/components/ui/button';
import { Table } from '@/components/ui/table';
import { DateText, MoneyText } from '@/components/ui/values';
import type { billingOverview } from '@/lib/billing/plan';
import type { Place } from '@/lib/billing/rules';
import type { Translate } from '@/lib/i18n/translate';
import { isCurrency, money, type CurrencyCode } from '@/lib/money';
import { localDigits } from '@/lib/text/digits';
import { invoicePage } from './work';
import { BUILT_MODULES } from '@/lib/business/modules';
import type { PlanOverview } from '@/lib/plans/overview';
import { formatNumber } from '@/lib/text/digits';

export type Invoice = Awaited<ReturnType<typeof billingOverview>>['invoices'][number];
type State = 'open' | 'paid' | 'void' | 'due' | 'returned';
const TONES: Record<State, BadgeTone> = {
  open: 'warning',
  paid: 'success',
  void: 'neutral',
  due: 'info',
  returned: 'neutral',
};
export const StateBadge = ({ state, t }: { state: string; t: Translate }) => (
  <Badge tone={TONES[state as State]}>{t(`billing.invoice.states.${state as State}`)}</Badge>
);
export const currencyOf = (code: string): CurrencyCode => (isCurrency(code) ? code : 'IRR');
export const Sum = ({
  amount,
  currency,
  t,
}: {
  amount: bigint;
  currency: string;
  t: Translate;
}) => <MoneyText value={money(amount, currencyOf(currency))} t={t} />;

/** What was bought, in the language of the page. */
export function titleOf(row: { title: unknown; kind: string }, t: Translate): string {
  const { fa, en, period } = row.title as { fa?: string; en?: string; period?: string };
  const name = (t.locale === 'fa' ? fa : en) ?? '';
  const what =
    period === 'month' || period === 'year'
      ? t('billing.invoice.period', {
          name,
          period: t(period === 'month' ? 'billing.plans.monthly' : 'billing.plans.yearly'),
        })
      : name;
  return row.kind === 'refund' ? t('billing.invoice.back', { name: what }) : what;
}
export const nameOf = (row: Pick<Invoice, 'number' | 'title' | 'kind'>, t: Translate): string =>
  row.number === null
    ? titleOf(row, t)
    : t('billing.invoice.one', { number: localDigits(String(row.number), t.locale) });

export function InvoiceTable({ rows, place, t }: { rows: Invoice[]; place: Place; t: Translate }) {
  return (
    <Table
      caption={t('billing.invoice.list')}
      rows={rows}
      rowKey={({ id }) => id}
      columns={[
        {
          key: 'title',
          header: t('billing.invoice.title'),
          cell: (row) => (
            <TextLink
              href={invoicePage(row.id)}
              className="-my-2 inline-flex min-h-control items-center py-2 @xl:my-0 @xl:min-h-8 @xl:py-0"
            >
              {titleOf(row, t)}
            </TextLink>
          ),
        },
        {
          key: 'state',
          header: t('billing.invoice.state'),
          cell: ({ status }) => <StateBadge state={status} t={t} />,
        },
        {
          key: 'day',
          header: t('billing.invoice.day'),
          cell: ({ paidAt, createdAt }) => (
            <DateText
              value={paidAt ?? createdAt}
              zone={place.zone}
              calendar={place.calendar}
              t={t}
            />
          ),
        },
        {
          key: 'total',
          header: t('billing.invoice.amount'),
          numeric: true,
          cell: ({ total, currency }) => <Sum amount={total} currency={currency} t={t} />,
        },
      ]}
    />
  );
}

/**
 * What a plan holds today, in the words of the business. A number that is not there is not promised, and neither
 * is a module that has no pages yet.
 */
export function contentsOf(
  t: Translate,
  plan: Pick<PlanOverview['plans'][number], 'limits' | 'users' | 'modules'>,
): string[] {
  const { limits } = plan;
  const number = (value: number) => formatNumber(value, t.locale);
  const out = [
    plan.users === null
      ? t('business.plan.noUserLimit')
      : t('business.plan.userCount', { count: plan.users }),
  ];
  if (limits.customers !== undefined)
    out.push(
      limits.customers === null
        ? t('billing.plans.noCustomers')
        : t('billing.plans.customers', { count: number(limits.customers) }),
    );
  if (limits.credits !== undefined)
    out.push(
      limits.credits === null
        ? t('billing.plans.noCredits')
        : t('billing.plans.credits', { count: number(limits.credits) }),
    );
  if (limits.automations !== undefined)
    out.push(
      limits.automations === null
        ? t('billing.plans.noAutomations')
        : t('billing.plans.automations', { count: limits.automations }),
    );
  if (limits.advice) out.push(t('billing.plans.advice', { count: limits.advice }));
  if (limits.api_calls) out.push(t('billing.plans.api', { count: number(limits.api_calls) }));
  return [
    ...out,
    t('business.plan.core'),
    ...[...BUILT_MODULES]
      .filter((name) => plan.modules.includes(name))
      .map((name) => t(`business.modules.${name}`)),
  ];
}
