import { zoneOf } from '@/app/app/account/work';
import { read } from '@/app/admin/run';
import { Badge } from '@/components/ui/badge';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { NoPermissionState } from '@/components/ui/states';
import { Table } from '@/components/ui/table';
import { DateText, Ltr } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import { mayPlatform } from '@/lib/platform/actions';
import { listStaff } from '@/lib/platform/people/staff';
import { requirePlatform } from '@/lib/platform/server';
import { EmergencyFacts } from './emergency/facts';
import { StaffState } from './state';

export default async function StaffPage() {
  const staff = await requirePlatform('staff.view');
  const [t, { found }] = await Promise.all([getT(), read(staff, listStaff)]);
  if (!found) return <NoPermissionState level={1} t={t} text={t('platform.noAccess')} />;
  const zone = zoneOf(t.locale);
  const colleagues = found.filter(({ isEmergency }) => !isEmergency);
  const emergency = found.find((one) => one.isEmergency && one.status === 'active') ?? null;
  return (
    <div className="grid gap-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid gap-1">
          <h1 className="text-xl">{t('platformPeople.staff.title')}</h1>
          <p className="text-sm text-secondary">{t('platformPeople.staff.text')}</p>
        </div>
        {mayPlatform(staff.role, 'staff.edit') && (
          <ButtonLink variant="primary" href="/admin/staff/invite">
            {t('platformPeople.staff.invite')}
          </ButtonLink>
        )}
      </header>
      <Table
        caption={t('platformPeople.staff.caption')}
        rows={colleagues}
        rowKey={({ id }) => id}
        columns={[
          {
            key: 'name',
            header: t('platformPeople.staff.columns.name'),
            cell: (row) => (
              <span className="flex flex-wrap items-center gap-2">
                <TextLink href={`/admin/staff/${row.id}`} className="wrap-anywhere">
                  {row.name}
                </TextLink>
                {row.isMe && <Badge>{t('platformPeople.staff.you')}</Badge>}
              </span>
            ),
          },
          {
            key: 'login',
            header: t('platformPeople.staff.columns.login'),
            cell: ({ login }) => <Ltr>{login}</Ltr>,
          },
          {
            key: 'role',
            header: t('platformPeople.staff.columns.role'),
            cell: ({ role }) => t(`platform.roles.${role}`),
          },
          {
            key: 'state',
            header: t('platformPeople.staff.columns.state'),
            cell: (row) => <StaffState t={t} of={row} />,
          },
          {
            key: 'last',
            header: t('platformPeople.staff.columns.last'),
            cell: ({ lastSignIn }) =>
              lastSignIn ? (
                <DateText value={lastSignIn} zone={zone} t={t} withTime />
              ) : (
                t('platformPeople.staff.never')
              ),
          },
        ]}
      />
      <Section
        title={t('platformPeople.emergency.title')}
        text={t('platformPeople.emergency.text')}
        actions={
          mayPlatform(staff.role, 'staff.emergency') &&
          !staff.isEmergency && (
            <ButtonLink href="/admin/staff/emergency">
              {t('platformPeople.emergency.manage')}
            </ButtonLink>
          )
        }
      >
        <EmergencyFacts t={t} of={emergency} />
      </Section>
    </div>
  );
}
