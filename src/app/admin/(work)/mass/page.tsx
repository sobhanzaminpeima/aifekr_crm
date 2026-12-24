import { read } from '@/app/admin/run';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { Table } from '@/components/ui/table';
import { getT } from '@/lib/i18n/server';
import { listMass, type MassRow } from '@/lib/platform/business/mass';
import { requirePlatform } from '@/lib/platform/server';
import { PageHead, When } from '../businesses/parts/shared';
import { kindName, MassBadge, resultWords } from './words';

/** Work on many businesses at once: what runs and what is done. Everybody of us may stop it. */
export default async function MassPage() {
  const staff = await requirePlatform('mass.stop');
  const { found } = await read(staff, listMass);
  if (!found) return null;
  const t = await getT();
  const { canRun, rows } = found;
  const add = canRun && (
    <ButtonLink href="/admin/mass/new" variant="primary">
      {t('platformBusiness.mass.add')}
    </ButtonLink>
  );
  return (
    <div className="grid gap-6">
      <PageHead
        title={t('platformBusiness.mass.title')}
        text={t('platformBusiness.mass.text')}
        actions={rows.length > 0 && add}
      />
      {rows.length === 0 ? (
        <EmptyState
          title={t('platformBusiness.mass.none')}
          text={t('platformBusiness.mass.noneText')}
          action={add}
        />
      ) : (
        <Table<MassRow>
          caption={t('platformBusiness.mass.title')}
          rows={rows}
          rowKey={(row) => row.id}
          columns={[
            {
              key: 'kind',
              header: t('platformBusiness.mass.kind'),
              cell: (row) => (
                <TextLink href={`/admin/mass/${row.id}`}>{kindName(t, row.action)}</TextLink>
              ),
            },
            {
              key: 'status',
              header: t('platformBusiness.list.status'),
              cell: (row) => <MassBadge status={row.status} t={t} />,
            },
            {
              key: 'result',
              header: t('platformBusiness.mass.result'),
              cell: (row) => resultWords(t, row),
            },
            { key: 'by', header: t('platformBusiness.mass.by'), cell: (row) => row.by },
            {
              key: 'at',
              header: t('platformBusiness.mass.at'),
              cell: (row) => <When at={row.createdAt} t={t} />,
            },
          ]}
        />
      )}
    </div>
  );
}
