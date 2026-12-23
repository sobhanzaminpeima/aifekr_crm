import { Plus } from 'lucide-react';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { Table } from '@/components/ui/table';
import { requireMember } from '@/lib/accounts/server';
import { getT } from '@/lib/i18n/server';
import { listRoles } from '@/lib/staff/custom-roles';
import { Nothing, PageHead } from '../staff/parts';
import { read } from '../staff/server';

export default async function RolesPage() {
  const member = await requireMember();
  const t = await getT();
  const { found: roles } = await read(member, listRoles);
  if (!roles) {
    return (
      <Nothing
        t={t}
        why="denied"
        title={t('staff.roles.missingTitle')}
        text={t('staff.roles.missingText')}
        back={{ href: '/app', label: t('ui.backToToday') }}
      />
    );
  }
  const make = (
    <ButtonLink variant="primary" href="/app/roles/new">
      <Plus aria-hidden />
      {t('staff.roles.make')}
    </ButtonLink>
  );
  const isEmpty = roles.length === 0;
  return (
    <div className="grid gap-6">
      <PageHead
        title={t('staff.roles.title')}
        text={t('staff.roles.text')}
        actions={!isEmpty && make}
      />
      {isEmpty ? (
        <EmptyState
          title={t('staff.roles.noneTitle')}
          text={t('staff.roles.noneText')}
          action={make}
        />
      ) : (
        <Table
          caption={t('staff.roles.caption')}
          rows={roles}
          rowKey={({ id }) => id}
          columns={[
            {
              key: 'name',
              header: t('staff.roles.name'),
              cell: ({ id, name }) => (
                <TextLink href={`/app/roles/${id}`} className="wrap-anywhere">
                  <bdi>{name}</bdi>
                </TextLink>
              ),
            },
            {
              key: 'may',
              header: t('staff.roles.may'),
              cell: ({ actions }) => t('staff.roles.actionCount', { count: actions.length }),
            },
            {
              key: 'people',
              header: t('staff.roles.people'),
              cell: ({ members }) => t('staff.roles.peopleCount', { count: members }),
            },
            {
              key: 'invitations',
              header: t('staff.invitations.title'),
              cell: ({ invitations }) => t('staff.roles.invitationCount', { count: invitations }),
            },
          ]}
        />
      )}
    </div>
  );
}
