import { Badge } from '@/components/ui/badge';
import { TextLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { DateText, MixedText } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import { security } from '@/lib/security';
import { ActButton } from '../parts/act-button';
import { Head } from '../parts/head';
import { self, zoneOf } from '../work';
import { readAlert, readAllAlerts } from './actions';
import { alertText } from './text';

/** Where to act, when it was somebody else. */
const LINKS = {
  new_device: ['/app/account/sessions', 'security.news.devices'],
  phone_change_started: ['/app/account/phone', 'security.phone.see'],
  password_leaked: ['/app/account/password', 'security.password.change'],
  second_factor_failed: ['/app/account/password', 'security.password.title'],
  recovery_failed: ['/app/account/codes', 'security.codes.title'],
  proof_failed: ['/app/account/sessions', 'security.news.devices'],
  export_requested: ['/app/pilot/data', 'pilot.title'],
  export_ready: ['/app/pilot/data', 'pilot.title'],
  erasure_requested: ['/app/pilot/data', 'pilot.title'],
  erasure_approved: ['/app/pilot/data', 'pilot.title'],
  welcome: ['/help', 'pilot.help'],
  weekly: ['/app/pilot', 'agents.pilot'],
  weekly_weak: ['/app/pilot', 'agents.pilot'],
  weekly_saved: ['/app/pilot', 'agents.pilot'],
  first_steps_channel: ['/help', 'pilot.help'],
  use_falls: ['/app/settings/messages', 'provider.messages.title'],
  sorry_late: ['/app/settings/messages', 'provider.messages.title'],
  sorry_answers: ['/app/settings/messages', 'provider.messages.title'],
  care_note: ['/app/settings/messages', 'provider.messages.title'],
  passkey_suspicious: ['/app/account/passkeys', 'security.passkeys.title'],
} as const;
const linkOf = (kind: string) =>
  Object.hasOwn(LINKS, kind) ? LINKS[kind as keyof typeof LINKS] : null;

export default async function AlertsPage() {
  const person = await self();
  const [t, alerts] = await Promise.all([getT(), security().alerts.list(person.userId)]);
  const zone = zoneOf(t.locale);
  return (
    <div className="grid max-w-2xl gap-6">
      <Head
        t={t}
        title={t('security.news.title')}
        text={t('security.news.text')}
        actions={
          alerts.some(({ readAt }) => !readAt) && (
            <ActButton action={readAllAlerts} label={t('security.news.readAll')} />
          )
        }
      />
      {alerts.length === 0 ? (
        <EmptyState title={t('security.news.noneTitle')} text={t('security.news.noneText')} />
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {alerts.map(({ id, kind, data, createdAt, readAt }) => {
            const text = alertText(t, kind, data);
            const link = linkOf(kind);
            return (
              <li key={id} className="grid gap-2 py-4">
                <p className="wrap-anywhere">
                  <MixedText>{text}</MixedText>
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-secondary">
                  {!readAt && <Badge tone="info">{t('security.news.fresh')}</Badge>}
                  <DateText value={createdAt} zone={zone} t={t} withTime />
                  {link && (
                    <TextLink href={link[0]} className="inline-flex min-h-control items-center">
                      {t(link[1])}
                    </TextLink>
                  )}
                  {!readAt && (
                    <ActButton
                      variant="quiet"
                      action={readAlert.bind(null, id)}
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
