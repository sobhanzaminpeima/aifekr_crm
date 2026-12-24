import { Plus } from 'lucide-react';
import { read } from '@/app/admin/run';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { Table } from '@/components/ui/table';
import { NumberText } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import { listAnnouncements, type AnnouncementRow } from '@/lib/platform/product/announcements';
import { requirePlatform } from '@/lib/platform/server';
import { PageHead, When } from '../businesses/parts/shared';
import { AnnouncementBadge } from './state-badge';

export default async function AnnouncementsPage() {
  const staff = await requirePlatform('announcement.view');
  const { found } = await read(staff, listAnnouncements);
  if (!found) return null;
  const t = await getT();
  const { canEdit, rows } = found;
  const add = canEdit && (
    <ButtonLink href="/admin/announcements/new" variant="primary">
      <Plus aria-hidden />
      {t('platformBusiness.announce.add')}
    </ButtonLink>
  );
  return (
    <div className="grid gap-6">
      <PageHead
        title={t('platformBusiness.announce.title')}
        text={t('platformBusiness.announce.text')}
        actions={rows.length > 0 && add}
      />
      {rows.length === 0 ? (
        <EmptyState
          title={t('platformBusiness.announce.none')}
          text={t('platformBusiness.announce.noneText')}
          action={add}
        />
      ) : (
        <Table<AnnouncementRow>
          caption={t('platformBusiness.announce.title')}
          rows={rows}
          rowKey={(row) => row.id}
          columns={[
            {
              key: 'title',
              header: t('platformBusiness.announce.name'),
              cell: (row) => (
                <TextLink href={`/admin/announcements/${row.id}`} className="wrap-anywhere">
                  {t.locale === 'fa' ? row.titleFa : row.titleEn}
                </TextLink>
              ),
            },
            {
              key: 'kind',
              header: t('platformBusiness.announce.kind'),
              cell: (row) => t(`platformBusiness.announce.kinds.${row.kind}`),
            },
            {
              key: 'state',
              header: t('platformBusiness.list.status'),
              cell: (row) => <AnnouncementBadge state={row.state} t={t} />,
            },
            {
              key: 'start',
              header: t('platformBusiness.announce.starts'),
              cell: (row) => <When at={row.startsAt} t={t} />,
            },
            {
              key: 'end',
              header: t('platformBusiness.announce.ends'),
              cell: (row) =>
                row.endsAt ? <When at={row.endsAt} t={t} /> : t('platformBusiness.announce.noEnd'),
            },
            {
              key: 'reads',
              header: t('platformBusiness.announce.reads'),
              numeric: true,
              cell: (row) => <NumberText value={row.reads} t={t} />,
            },
          ]}
        />
      )}
    </div>
  );
}
