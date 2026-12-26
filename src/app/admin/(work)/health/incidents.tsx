import { Badge } from '@/components/ui/badge';
import { Section } from '@/components/ui/card';
import { Table } from '@/components/ui/table';
import { Ltr, NumberText } from '@/components/ui/values';
import type { Translate } from '@/lib/i18n/translate';
import type { readIncidents } from '@/lib/platform/operations/events';
import { isIncident } from '@/lib/platform/operations/watch';
import { When } from '../businesses/parts/shared';

type Found = Awaited<ReturnType<typeof readIncidents>>;
const nameOf = (t: Translate, key: string) =>
  isIncident(key) ? t(`platform.incidents.${key}`) : key;

/** What is wrong now, what was, and which errors nobody expected. */
export function Incidents({ found, t }: { found: Found; t: Translate }) {
  const { open, past, errors } = found;
  return (
    <>
      <Section title={t('platformOperations.incidents.title')}>
        {open.length === 0 ? (
          <p className="text-sm">
            <Badge tone="success">{t('platformOperations.incidents.none')}</Badge>
          </p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {open.map((row) => (
              <li key={row.id} className="grid gap-1 py-3 text-sm">
                <p className="font-medium text-danger">{nameOf(t, row.key)}</p>
                <p className="flex flex-wrap gap-x-4 text-secondary">
                  <span>
                    {t('platformOperations.incidents.since')} <When at={row.openedAt} t={t} />
                  </span>
                  <span>
                    {t(
                      row.outsideAt
                        ? 'platformOperations.incidents.outsideYes'
                        : 'platformOperations.incidents.outsideNo',
                    )}
                  </span>
                </p>
              </li>
            ))}
          </ul>
        )}
        {past.length > 0 && (
          <details>
            <summary className="min-h-control cursor-pointer">
              {t('platformOperations.incidents.past')}
            </summary>
            <ul className="grid gap-2 text-sm">
              {past.map((row) => (
                <li key={row.id} className="flex flex-wrap justify-between gap-x-4">
                  <span>{nameOf(t, row.key)}</span>
                  <span className="text-secondary">
                    <When at={row.resolvedAt!} t={t} />
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </Section>
      <Section
        title={t('platformOperations.incidents.errors')}
        text={t('platformOperations.incidents.errorsText')}
      >
        {errors.length === 0 ? (
          <p className="text-sm text-secondary">{t('platformOperations.incidents.noErrors')}</p>
        ) : (
          <Table<Found['errors'][number]>
            caption={t('platformOperations.incidents.errors')}
            rows={errors}
            rowKey={(row) => `${row.source} ${row.code}`}
            columns={[
              {
                key: 'source',
                header: t('platformOperations.incidents.source'),
                cell: (row) => <Ltr>{row.source}</Ltr>,
              },
              {
                key: 'code',
                header: t('platformOperations.incidents.code'),
                cell: (row) => <Ltr>{row.code}</Ltr>,
              },
              {
                key: 'count',
                header: t('platformOperations.incidents.count'),
                numeric: true,
                cell: (row) => <NumberText value={row.count} t={t} />,
              },
              {
                key: 'last',
                header: t('platformOperations.incidents.last'),
                cell: (row) => (row.last ? <When at={row.last} t={t} /> : '—'),
              },
            ]}
          />
        )}
      </Section>
    </>
  );
}
