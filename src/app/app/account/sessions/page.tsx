import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DateText } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import { security } from '@/lib/security';
import { AskFirst } from '../parts/ask-first';
import { Head } from '../parts/head';
import { NameDialog } from '../parts/name-dialog';
import { self, zoneOf } from '../work';
import { endDevice, endOtherDevices, nameDevice } from './actions';

export default async function SessionsPage() {
  const person = await self();
  const [t, sessions] = await Promise.all([getT(), security().account.listSessions(person)]);
  const zone = zoneOf(t.locale);
  return (
    <div className="grid max-w-2xl gap-6">
      <Head
        t={t}
        title={t('security.sessions.title')}
        text={t('security.sessions.text')}
        actions={
          sessions.length > 1 && (
            <AskFirst
              label={t('security.sessions.endAll')}
              title={t('security.sessions.endAllTitle')}
              text={t('security.sessions.endAllText')}
              done={t('security.sessions.allEnded')}
              action={endOtherDevices}
            />
          )
        }
      />
      <ul className="divide-y divide-border border-y border-border">
        {sessions.map((one) => {
          const { sessionId, isThis, createdAt, lastSeenAt } = one;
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
              </div>
              <div className="flex flex-wrap gap-1">
                <NameDialog
                  key={name}
                  trigger={
                    <Button variant="quiet" aria-label={t('security.sessions.renameOf', { name })}>
                      {t('security.sessions.rename')}
                    </Button>
                  }
                  title={t('security.sessions.renameOf', { name })}
                  label={t('security.sessions.name')}
                  submit={t('ui.save')}
                  done={t('security.account.saved')}
                  name={one.name ?? ''}
                  action={nameDevice.bind(null, sessionId)}
                />
                {!isThis && (
                  <AskFirst
                    label={t('security.sessions.end')}
                    fullLabel={t('security.sessions.endOf', { name })}
                    title={t('security.sessions.endTitle', { name })}
                    text={t('security.sessions.endText')}
                    done={t('security.sessions.ended')}
                    action={endDevice.bind(null, sessionId)}
                  />
                )}
              </div>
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
