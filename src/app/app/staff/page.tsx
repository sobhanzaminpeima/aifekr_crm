import { UserRoundPlus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { CursorNav } from '@/components/ui/cursor-nav';
import { EmptyState } from '@/components/ui/states';
import { Table } from '@/components/ui/table';
import { Ltr } from '@/components/ui/values';
import { requireMember } from '@/lib/accounts/server';
import { getMessages, getT } from '@/lib/i18n/server';
import type { Translate } from '@/lib/i18n/translate';
import { listInvitations } from '@/lib/staff/invitations';
import { listStaff } from '@/lib/staff/people';
import { InvitationMenu } from './invitation-menu';
import { branchText, nameText, Nothing, PageHead, phoneText, roleText } from './parts';
import { read } from './server';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (value: string | string[] | undefined) =>
  typeof value === 'string' ? value : undefined;

export default async function StaffPage({ searchParams }: Props) {
  const member = await requireMember();
  const [t, query] = await Promise.all([getT(), searchParams]);
  const [after, before] = [one(query.after), one(query.before)];
  const isFirst = !after && !before;
  const { found } = await read(member, async (scope) => ({
    staff: await listStaff(scope, { after, before }),
    invitations: isFirst ? await listInvitations(scope) : [],
  }));
  if (!found) {
    const back = { href: '/app', label: t('ui.backToToday') };
    return (
      <Nothing
        t={t}
        why="denied"
        title={t('staff.list.noneTitle')}
        text={t('staff.list.noneText')}
        back={back}
      />
    );
  }
  const { staff, invitations } = found;
  return (
    <div className="grid gap-8">
      <PageHead
        title={t('staff.list.title')}
        text={t('staff.list.text')}
        actions={
          staff.canInvite && (
            <ButtonLink variant="primary" href="/app/staff/invite">
              <UserRoundPlus aria-hidden />
              {t('staff.list.invite')}
            </ButtonLink>
          )
        }
      />
      <Members t={t} {...staff} />
      {invitations.length > 0 && <Invitations t={t} rows={invitations} />}
    </div>
  );
}

function Members(props: { t: Translate } & Awaited<ReturnType<typeof listStaff>>) {
  const { t, members, previous, next } = props;
  if (members.length === 0) {
    return <EmptyState title={t('staff.list.noneTitle')} text={t('staff.list.noneText')} />;
  }
  return (
    <div className="grid gap-4">
      <Table
        caption={t('staff.list.caption')}
        rows={members}
        rowKey={({ id }) => id}
        columns={[
          {
            key: 'name',
            header: t('staff.list.name'),
            cell: ({ id, name, phone, isSelf }) => (
              <span className="flex flex-wrap items-center gap-x-2 wrap-anywhere">
                <TextLink href={`/app/staff/${id}`}>
                  <bdi>{nameText(t, name, phone)}</bdi>
                </TextLink>
                {isSelf && <Badge>{t('staff.you')}</Badge>}
              </span>
            ),
          },
          {
            key: 'role',
            header: t('staff.list.role'),
            cell: ({ place, roleName }) => roleText(t, place, roleName),
          },
          {
            key: 'branches',
            header: t('staff.list.branches'),
            cell: ({ place, branchNames }) => branchText(t, place, branchNames),
          },
          {
            key: 'records',
            header: t('staff.list.records'),
            cell: ({ place }) => t(`staff.records.${place.ownOnly ? 'own' : 'all'}`),
          },
          {
            key: 'state',
            header: t('staff.list.state'),
            cell: ({ isActive }) => (
              <Badge tone={isActive ? 'success' : 'neutral'}>
                {t(`staff.list.${isActive ? 'active' : 'closed'}`)}
              </Badge>
            ),
          },
        ]}
      />
      {(previous || next) && (
        <CursorNav
          t={t}
          previous={previous && `/app/staff?before=${previous}`}
          next={next && `/app/staff?after=${next}`}
        />
      )}
    </div>
  );
}

type InvitationRows = Awaited<ReturnType<typeof listInvitations>>;

async function Invitations({ t, rows }: { t: Translate; rows: InvitationRows }) {
  const texts = (await getMessages()).staff.invitations;
  return (
    <Section title={t('staff.invitations.title')} text={t('staff.invitations.text')}>
      <Table
        caption={t('staff.invitations.caption')}
        rows={rows}
        rowKey={({ id }) => id}
        columns={[
          {
            key: 'name',
            header: t('staff.list.name'),
            cell: ({ name }) => <bdi className="wrap-anywhere">{name}</bdi>,
          },
          {
            key: 'phone',
            header: t('staff.invitations.phone'),
            cell: ({ phone, canEdit }) => <Ltr>{phoneText(t, phone, canEdit)}</Ltr>,
          },
          {
            key: 'role',
            header: t('staff.list.role'),
            cell: ({ place, roleName }) => roleText(t, place, roleName),
          },
          {
            key: 'branches',
            header: t('staff.list.branches'),
            cell: ({ place, branchNames }) => branchText(t, place, branchNames),
          },
          {
            key: 'state',
            header: t('staff.list.state'),
            cell: ({ state, daysLeft }) =>
              state === 'waiting' ? (
                t('staff.invitations.waiting', { count: daysLeft })
              ) : (
                <Badge tone="warning">{t(`staff.invitations.${state}`)}</Badge>
              ),
          },
          {
            key: 'more',
            header: t('staff.invitations.actions'),
            corner: true,
            cell: ({ id, name, canEdit }) =>
              canEdit && (
                <InvitationMenu
                  id={id}
                  again={texts.again}
                  cancel={texts.cancel}
                  texts={{
                    more: t('staff.invitations.more', { name }),
                    againDone: t('staff.invitations.againDone', { name }),
                    cancelTitle: t('staff.invitations.cancelTitle', { name }),
                    cancelText: texts.cancelText,
                    cancelDone: t('staff.invitations.cancelDone', { name }),
                  }}
                />
              ),
          },
        ]}
      />
    </Section>
  );
}
