import { AskFirst } from '@/app/app/account/parts/ask-first';
import { zoneOf } from '@/app/app/account/work';
import { Badge } from '@/components/ui/badge';
import { DateText, Ltr } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import { people } from '@/lib/platform/people';
import { requireStaff } from '@/lib/platform/server';
import { Head } from '../parts/head';
import { endOtherSessions, endOwnSession } from './actions';

export default async function AdminSessionsPage() {
  const staff = await requireStaff();
  const [t, sessions] = await Promise.all([getT(), people().me.listSessions(staff)]);
  const zone = zoneOf(t.locale);
  return (
    <div className="grid max-w-2xl gap-6">
      <Head
        back={{ href: '/admin/me', label: t('platformPeople.me.back') }}
        title={t('security.sessions.title')}
        text={t('security.sessions.text')}
        actions={
          sessions.length > 1 && (
            <AskFirst
              label={t('security.sessions.endAll')}
              title={t('security.sessions.endAllTitle')}
              text={t('security.sessions.endAllText')}
              done={t('security.sessions.allEnded')}
              action={endOtherSessions}
            />
          )
        }
      />
      <ul className="divide-y divide-border border-y border-border">
        {sessions.map(({ sessionId, isThis, address, createdAt, lastSeenAt, ...one }) => {
          const name = one.name || t('security.unknownDevice');
          return (
            <li key={sessionId} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
              <div className="grid min-w-0 grow basis-48 gap-1">
                <h2 className="flex flex-wrap items-center gap-2 text-md font-medium wrap-anywhere">
                  <bdi>{name}</bdi>
                  {isThis && <Badge tone="success">{t('security.sessions.current')}</Badge>}
                </h2>
                <p className="text-sm text-secondary">
                  {t('security.sessions.seen')}{' '}
                  <DateText value={lastSeenAt} zone={zone} t={t} withTime />
                </p>
                <p className="text-sm text-secondary">
                  {t('security.sessions.since')}{' '}
                  <DateText value={createdAt} zone={zone} t={t} withTime />
                </p>
                {address && (
                  <p className="text-sm text-secondary wrap-anywhere">
                    <Ltr>{address}</Ltr>
                  </p>
                )}
              </div>
              {!isThis && (
                <AskFirst
                  label={t('security.sessions.end')}
                  fullLabel={t('security.sessions.endOf', { name })}
                  title={t('security.sessions.endTitle', { name })}
                  text={t('security.sessions.endText')}
                  done={t('security.sessions.ended')}
                  action={endOwnSession.bind(null, sessionId)}
                />
              )}
            </li>
          );
        })}
      </ul>
      {sessions.length === 1 && (
        <p className="text-sm text-secondary">{t('security.sessions.only')}</p>
      )}
    </div>
  );
}
