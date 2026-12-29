import { ActButton } from '@/app/app/account/parts/act-button';
import { zoneOf } from '@/app/app/account/work';
import { Badge } from '@/components/ui/badge';
import { TextLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { DateText, MixedText } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import { mayPlatform } from '@/lib/platform/actions';
import { people } from '@/lib/platform/people';
import { requireStaff } from '@/lib/platform/server';
import { Head } from '../parts/head';
import { readOwnAlert, readOwnAlerts } from './actions';
import { staffAlertText } from './text';

/** Where to act or to look, and who may open that page. */
const LINKS = {
  new_device: ['/admin/me/sessions', 'security.news.devices', 'approval.view'],
  sign_in_failed: ['/admin/me/password', 'security.password.change', 'approval.view'],
  recovery_code_used: ['/admin/me/codes', 'security.codes.title', 'approval.view'],
  passkey_suspicious: ['/admin/me/passkeys', 'security.passkeys.title', 'approval.view'],
  emergency_used: ['/admin/staff/emergency', 'platformPeople.emergency.title', 'staff.emergency'],
  staff_added: ['/admin/staff', 'platformPeople.staff.title', 'staff.view'],
  staff_changed: ['/admin/staff', 'platformPeople.staff.title', 'staff.view'],
  approval_waiting: ['/admin/approvals', 'platformPeople.approvals.title', 'approval.view'],
  incident: ['/admin/health', 'platformBusiness.health.title', 'health.view'],
  approval_decided: ['/admin/approvals', 'platformPeople.approvals.title', 'approval.view'],
} as const;
const linkOf = (kind: string) =>
  Object.hasOwn(LINKS, kind) ? LINKS[kind as keyof typeof LINKS] : null;

export default async function AdminAlertsPage() {
  const staff = await requireStaff();
  const [t, alerts] = await Promise.all([getT(), people().me.listAlerts(staff)]);
  const zone = zoneOf(t.locale);
  return (
    <div className="grid max-w-2xl gap-6">
      <Head
        back={{ href: '/admin/me', label: t('platformPeople.me.back') }}
        title={t('security.news.title')}
        text={t('security.news.text')}
        actions={
          alerts.some(({ readAt }) => !readAt) && (
            <ActButton action={readOwnAlerts} label={t('security.news.readAll')} />
          )
        }
      />
      {alerts.length === 0 ? (
        <EmptyState title={t('security.news.noneTitle')} text={t('security.news.noneText')} />
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {alerts.map(({ id, kind, data, createdAt, readAt }) => {
            const link = linkOf(kind);
            return (
              <li key={id} className="grid gap-2 py-4">
                <p className="wrap-anywhere">
                  <MixedText>{staffAlertText(t, kind, data)}</MixedText>
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-secondary">
                  {!readAt && <Badge tone="info">{t('security.news.fresh')}</Badge>}
                  <DateText value={createdAt} zone={zone} t={t} withTime />
                  {link && mayPlatform(staff.role, link[2]) && (
                    <TextLink href={link[0]} className="inline-flex min-h-control items-center">
                      {t(link[1])}
                    </TextLink>
                  )}
                  {!readAt && (
                    <ActButton
                      variant="quiet"
                      action={readOwnAlert.bind(null, id)}
                      label={t('security.news.read')}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
