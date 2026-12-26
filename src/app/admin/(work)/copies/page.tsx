import { z } from 'zod';
import { read } from '@/app/admin/run';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Section } from '@/components/ui/card';
import { Table } from '@/components/ui/table';
import { Ltr, NumberText } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import type { Translate } from '@/lib/i18n/translate';
import { readBackups, type BackupsPage } from '@/lib/platform/operations/backups';
import { requirePlatform } from '@/lib/platform/server';
import { formatNumber } from '@/lib/text/digits';
import { Facts, PageHead, When } from '../businesses/parts/shared';

type Latest = BackupsPage['latest'][number];
type Report = BackupsPage['history'][number];
const numbers = z
  .object({ bytes: z.number().optional(), seconds: z.number().optional() })
  .catch({});
const TONES: Record<Latest['state'], BadgeTone> = {
  verified: 'success',
  test: 'warning',
  failed: 'danger',
  late: 'danger',
  none: 'neutral',
};
const isKind = (kind: string): kind is Latest['kind'] =>
  ['backup', 'wal', 'files', 'drill', 'disk'].includes(kind);

const sizeOf = (bytes: number, t: Translate) => {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const step = Math.min(units.length - 1, Math.floor(Math.log2(Math.max(bytes, 1)) / 10));
  const value = formatNumber(Math.round((bytes / 1024 ** step) * 10) / 10, t.locale);
  return `${value} ${units[step]}`;
};

function Detail({ report, t }: { report: Report; t: Translate }) {
  const { bytes, seconds } = numbers.parse(report.data);
  return (
    <span className="flex flex-wrap gap-x-3">
      <span>
        {t(
          report.scope === 'live'
            ? 'platformOperations.copies.live'
            : 'platformOperations.copies.test',
        )}
      </span>
      {bytes !== undefined && (
        <span>{t('platformOperations.copies.size', { size: sizeOf(bytes, t) })}</span>
      )}
      {seconds !== undefined && (
        <span>{t('platformOperations.copies.seconds', { count: Math.round(seconds) })}</span>
      )}
      {report.reason && <Ltr>{report.reason}</Ltr>}
    </span>
  );
}

/** Whether the copies are there, fresh, and proven by a restore. */
export default async function CopiesPage() {
  const staff = await requirePlatform('backup.view');
  const { found } = await read(staff, readBackups);
  if (!found) return null;
  const t = await getT();
  const { latest, history, copies } = found;
  return (
    <div className="grid max-w-3xl gap-10">
      <PageHead
        title={t('platformOperations.copies.title')}
        text={t('platformOperations.copies.text')}
      />
      <Table<Latest>
        caption={t('platformOperations.copies.title')}
        rows={latest}
        rowKey={({ kind }) => kind}
        columns={[
          {
            key: 'what',
            header: t('platformOperations.copies.what'),
            cell: ({ kind }) => t(`platformOperations.copies.kinds.${kind}`),
          },
          {
            key: 'state',
            header: t('platformOperations.copies.state'),
            cell: ({ state }) => (
              <Badge tone={TONES[state]}>{t(`platformOperations.copies.states.${state}`)}</Badge>
            ),
          },
          {
            key: 'last',
            header: t('platformOperations.copies.last'),
            cell: ({ report }) => (report ? <When at={report.createdAt} t={t} /> : '—'),
          },
          {
            key: 'detail',
            header: t('platformOperations.copies.detail'),
            cell: ({ report }) => (report ? <Detail report={report} t={t} /> : '—'),
          },
        ]}
      />
      <Section
        title={t('platformOperations.copies.business')}
        text={t('platformOperations.copies.businessText')}
      >
        <Facts
          rows={[
            [
              t('platformOperations.copies.businesses'),
              <NumberText key="b" value={copies.businesses} t={t} />,
            ],
            [
              t('platformOperations.copies.count'),
              <NumberText key="c" value={copies.copies} t={t} />,
            ],
            [t('platformOperations.copies.bytes'), sizeOf(copies.bytes, t)],
            [
              t('platformOperations.copies.newest'),
              copies.newest ? <When key="n" at={copies.newest} t={t} /> : '—',
            ],
          ]}
        />
      </Section>
      <Section title={t('platformOperations.copies.history')}>
        {history.length === 0 ? (
          <p className="text-sm text-secondary">{t('platformOperations.copies.noHistory')}</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {history.map((report) => (
              <li key={report.id} className="grid gap-1 py-3 text-sm">
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Badge
                    tone={report.ok ? (report.scope === 'live' ? 'success' : 'neutral') : 'danger'}
                  >
                    {t(
                      report.ok
                        ? 'platformOperations.copies.ok'
                        : 'platformOperations.copies.states.failed',
                    )}
                  </Badge>
                  <span className="font-medium">
                    {isKind(report.kind)
                      ? t(`platformOperations.copies.kinds.${report.kind}`)
                      : report.kind}
                  </span>
                  <span className="text-secondary">
                    <When at={report.createdAt} t={t} />
                  </span>
                </p>
                <Detail report={report} t={t} />
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
