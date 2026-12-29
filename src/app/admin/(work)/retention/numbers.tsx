import { Button } from '@/components/ui/button';
import { Table } from '@/components/ui/table';
import { NumberText } from '@/components/ui/values';
import type { Renewal } from '@/lib/care/renewal';
import type { Translate } from '@/lib/i18n/translate';
import type { readCare, Week } from '@/lib/platform/care';
import { localDigits } from '@/lib/text/digits';
import { calendarOf, formatDay } from '@/lib/time';
import { WorkDialog } from '../businesses/parts/work-dialog';
import { fixed } from './actions';
import { isLeaveReason, leaveText, sumsText } from './texts';

const COLUMNS = ['fresh', 'activated', 'active', 'risk', 'gone', 'back'] as const;
export const Weeks = ({ rows, t }: { rows: readonly Week[]; t: Translate }) => (
  <Table<Week>
    caption={t('platformCare.weeks')}
    rows={rows}
    rowKey={({ from }) => from}
    columns={[
      {
        key: 'from',
        header: t('platformCare.week'),
        cell: ({ from }) => formatDay(from, t.locale, undefined, calendarOf(t.locale)),
      },
      ...COLUMNS.map((name) => ({
        key: name,
        header: t(`platformCare.numbers.${name}`),
        numeric: true,
        cell: (row: Week) => <NumberText value={row[name]} t={t} />,
      })),
    ]}
  />
);

export type RenewalRow = Renewal & { key: string; label: string };
type RenewalTableProps = {
  caption: string;
  first: string;
  rows: readonly RenewalRow[];
  t: Translate;
};
export const RenewalTable = ({ caption, first, rows, t }: RenewalTableProps) => (
  <Table<RenewalRow>
    caption={caption}
    rows={rows}
    rowKey={({ key }) => key}
    columns={[
      { key: 'label', header: first, cell: ({ label }) => label },
      {
        key: 'rate',
        header: t('platformCare.rate'),
        numeric: true,
        cell: ({ rate }) =>
          rate === null
            ? t('platformCare.nobody')
            : t('platformCare.percent', { count: localDigits(rate, t.locale) }),
      },
      {
        key: 'start',
        header: t('platformCare.start'),
        numeric: true,
        cell: ({ start }) => <NumberText value={start} t={t} />,
      },
      {
        key: 'kept',
        header: t('platformCare.kept'),
        numeric: true,
        cell: ({ kept }) => <NumberText value={kept} t={t} />,
      },
      {
        key: 'income',
        header: t('platformCare.income'),
        numeric: true,
        cell: ({ income }) => sumsText(t, income),
      },
      {
        key: 'lost',
        header: t('platformCare.lost'),
        numeric: true,
        cell: ({ lost }) => sumsText(t, lost),
      },
    ]}
  />
);

type Reasons = Awaited<ReturnType<typeof readCare>>['reasons'];
type ReasonsProps = { rows: Reasons; canDecide: boolean; t: Translate };
/** Why people left, and the button for a reason that is gone. */
export function Reasons({ rows, canDecide, t }: ReasonsProps) {
  if (rows.length === 0) return <p className="text-secondary">{t('platformCare.reasonsNone')}</p>;
  return (
    <ul className="divide-y divide-border border-y border-border text-sm">
      {rows.map(({ kind, reason, count }) => {
        const text = leaveText(t, kind, reason);
        return (
          <li
            key={`${kind}:${reason}`}
            className="flex min-h-control flex-wrap items-center justify-between gap-x-4 py-2"
          >
            <span>
              {text}: <NumberText value={count} t={t} />
            </span>
            {canDecide && isLeaveReason(reason) && (
              <WorkDialog
                trigger={
                  <Button variant="quiet" aria-label={t('platformCare.fixedOf', { reason: text })}>
                    {t('platformCare.fixed')}
                  </Button>
                }
                title={t('platformCare.fixedTitle', { reason: text })}
                text={t('platformCare.fixedText')}
                submit={t('platformCare.fixedSubmit')}
                done={t('platformCare.fixedDone')}
                action={fixed.bind(null, reason)}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}
