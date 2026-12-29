import { Badge, type BadgeTone } from '@/components/ui/badge';
import { TextLink } from '@/components/ui/button';
import { Table } from '@/components/ui/table';
import { MoneyText } from '@/components/ui/values';
import type { Translate } from '@/lib/i18n/translate';
import type { quotes, QuoteState } from '@/lib/invoices/quotes';
import type { Calendar } from '@/lib/time';
import { DayText } from '../invoices/parts';

const TONES: Record<QuoteState, BadgeTone> = {
  draft: 'neutral',
  sent: 'warning',
  accepted: 'success',
  declined: 'neutral',
  expired: 'danger',
  converted: 'success',
};
export const QuoteBadge = ({ state, t }: { state: QuoteState; t: Translate }) => (
  <Badge tone={TONES[state]}>{t(`invoice.quote.states.${state}`)}</Badge>
);

type Row = Awaited<ReturnType<typeof quotes>>[number];
export function QuoteList({
  rows,
  t,
  calendar,
  withName = true,
}: {
  rows: Row[];
  t: Translate;
  calendar: Calendar;
  withName?: boolean;
}) {
  return (
    <Table
      caption={t('invoice.quote.title')}
      rows={rows}
      rowKey={({ id }) => id}
      columns={[
        {
          key: 'number',
          header: t('invoice.number'),
          cell: ({ id, number }) => (
            <TextLink
              href={'/app/quotes/' + id}
              className="-my-2 inline-flex min-h-control items-center py-2 @xl:my-0 @xl:min-h-8 @xl:py-0"
            >
              {t('invoice.quote.one', { number })}
            </TextLink>
          ),
        },
        { key: 'title', header: t('invoice.quote.subject'), cell: ({ title }) => title },
        ...(withName
          ? [{ key: 'who', header: t('invoice.who'), cell: ({ name }: Row) => name }]
          : []),
        {
          key: 'state',
          header: t('invoice.state'),
          cell: (row) => <QuoteBadge state={row.state} t={t} />,
        },
        {
          key: 'until',
          header: t('invoice.quote.validUntil'),
          cell: ({ validUntil }) => <DayText day={validUntil} t={t} calendar={calendar} />,
        },
        {
          key: 'total',
          header: t('invoice.total'),
          numeric: true,
          cell: ({ total, currency }) => <MoneyText value={{ amount: total, currency }} t={t} />,
        },
      ]}
    />
  );
}
