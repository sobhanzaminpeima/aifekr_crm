import { read } from '@/app/admin/run';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { TextLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { Table } from '@/components/ui/table';
import { NumberText } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import { mayPlatform } from '@/lib/platform/actions';
import { readRetention, type RetentionPage as Found } from '@/lib/platform/operations/retention';
import { requirePlatform } from '@/lib/platform/server';
import { PageHead } from '../businesses/parts/shared';

type Row = Found['businesses'][number];
const TONES: Record<'green' | 'yellow' | 'red' | 'none', BadgeTone> = {
  green: 'success',
  yellow: 'warning',
  red: 'danger',
  none: 'neutral',
};

/** Which business may leave, from numbers alone. The ones that need care come first. */
export default async function RetentionPage() {
  const staff = await requirePlatform('retention.view');
  const { found } = await read(staff, readRetention);
  if (!found) return null;
  const t = await getT();
  const { businesses, totals } = found;
  const canOpen = mayPlatform(staff.role, 'business.view');
  const colourOf = (row: Row) => row.health?.colour ?? 'none';
  return (
    <div className="grid max-w-4xl gap-8">
      <PageHead
        title={t('platformOperations.retention.title')}
        text={t('platformOperations.retention.text')}
      />
      {businesses.length === 0 ? (
        <EmptyState
          title={t('platformOperations.retention.none')}
          text={t('platformOperations.retention.noneText')}
        />
      ) : (
        <>
          <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {(['red', 'yellow', 'green'] as const).map((colour) => (
              <li key={colour} className="flex items-center gap-2">
                <Badge tone={TONES[colour]}>
                  {t(`platformOperations.retention.colours.${colour}`)}
                </Badge>
                <NumberText value={totals[colour]} t={t} />
              </li>
            ))}
          </ul>
          <Table<Row>
            caption={t('platformOperations.retention.title')}
            rows={businesses}
            rowKey={({ id }) => id}
            columns={[
              {
                key: 'name',
                header: t('platformOperations.retention.name'),
                cell: ({ id, name }) =>
                  canOpen ? <TextLink href={`/admin/businesses/${id}`}>{name}</TextLink> : name,
              },
              {
                key: 'state',
                header: t('platformOperations.retention.state'),
                cell: (row) => (
                  <Badge tone={TONES[colourOf(row)]}>
                    {t(`platformOperations.retention.colours.${colourOf(row)}`)}
                  </Badge>
                ),
              },
              {
                key: 'why',
                header: t('platformOperations.retention.why'),
                cell: ({ health }) =>
                  !health ? (
                    '—'
                  ) : health.reasons.length ? (
                    <ul className="grid gap-1">
                      {health.reasons.map((reason) => (
                        <li key={reason}>{t(`platformOperations.retention.reasons.${reason}`)}</li>
                      ))}
                    </ul>
                  ) : (
                    t('platformOperations.retention.fine')
                  ),
              },
              {
                key: 'active',
                header: t('platformOperations.retention.active'),
                numeric: true,
                cell: ({ health }) =>
                  health ? <NumberText value={health.activeDays} t={t} /> : '—',
              },
              {
                key: 'waiting',
                header: t('platformOperations.retention.waiting'),
                numeric: true,
                cell: ({ health }) => (health ? <NumberText value={health.waiting} t={t} /> : '—'),
              },
            ]}
          />
        </>
      )}
    </div>
  );
}
