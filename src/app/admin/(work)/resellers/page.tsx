import { Plus } from 'lucide-react';
import { read } from '@/app/admin/run';
import { Sum } from '@/app/app/settings/plan/parts';
import { Badge } from '@/components/ui/badge';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { Table } from '@/components/ui/table';
import { NumberText } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import { listResellers } from '@/lib/platform/resellers';
import { requirePlatform } from '@/lib/platform/server';
import { Missing, PageHead } from '../businesses/parts/shared';
import { STAGES, STATES } from './tones';

export default async function ResellersPage() {
  const staff = await requirePlatform('reseller.view');
  const { found } = await read(staff, listResellers);
  if (!found) return <Missing />;
  const { rows, waiting, canEdit } = found;
  const t = await getT();
  const add = canEdit && (
    <ButtonLink href="/admin/resellers/new" variant="primary">
      <Plus aria-hidden />
      {t('platformResellers.add')}
    </ButtonLink>
  );
  return (
    <div className="grid gap-6">
      <PageHead
        title={t('platformResellers.title')}
        text={t('platformResellers.text')}
        actions={add}
      />
      {waiting > 0 && <p>{t('platformResellers.waiting', { count: waiting })}</p>}
      {rows.length === 0 ? (
        <EmptyState
          title={t('platformResellers.none')}
          text={t('platformResellers.noneText')}
          action={add}
        />
      ) : (
        <Table
          caption={t('platformResellers.title')}
          rows={rows}
          rowKey={({ id }) => id}
          columns={[
            {
              key: 'name',
              header: t('platformResellers.name'),
              cell: ({ id, name }) => (
                <TextLink href={`/admin/resellers/${id}`} className="wrap-anywhere">
                  {name}
                </TextLink>
              ),
            },
            {
              key: 'state',
              header: t('platformResellers.state'),
              cell: ({ status }) => (
                <Badge tone={STATES[status]}>
                  {t(`platformResellers.states.${status as 'active'}`)}
                </Badge>
              ),
            },
            {
              key: 'stage',
              header: t('platformResellers.stage'),
              cell: ({ stage }) => (
                <Badge tone={STAGES[stage]}>
                  {t(`platformResellers.stages.${stage as 'good'}`)}
                </Badge>
              ),
            },
            {
              key: 'level',
              header: t('platformResellers.level'),
              wideOnly: true,
              cell: ({ level }) => t(`platformResellers.levels.${level as 'start'}`),
            },
            {
              key: 'businesses',
              header: t('platformResellers.businesses'),
              numeric: true,
              cell: ({ businesses }) => <NumberText value={businesses} t={t} />,
            },
            {
              key: 'paying',
              header: t('platformResellers.paying'),
              numeric: true,
              cell: ({ paying }) => <NumberText value={paying} t={t} />,
            },
            {
              key: 'balance',
              header: t('platformResellers.balance'),
              numeric: true,
              cell: ({ balance, currency }) =>
                currency ? <Sum amount={balance} currency={currency} t={t} /> : '—',
            },
          ]}
        />
      )}
    </div>
  );
}
