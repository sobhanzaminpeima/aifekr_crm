import { AskFirst } from '@/app/app/account/parts/ask-first';
import { LogList } from '@/app/app/audit/log-list';
import { zoneOf } from '@/app/app/account/work';
import { PageHead } from '@/app/app/staff/parts';
import { read } from '@/app/admin/run';
import { Badge } from '@/components/ui/badge';
import { TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { NoPermissionState } from '@/components/ui/states';
import { Table } from '@/components/ui/table';
import { DateText, Ltr, mixed, NumberText } from '@/components/ui/values';
import { getMessages, getT } from '@/lib/i18n/server';
import type { Translate } from '@/lib/i18n/translate';
import { mayPlatform } from '@/lib/platform/actions';
import { securityOverview, type SecurityOverview } from '@/lib/platform/security';
import { requirePlatform } from '@/lib/platform/server';
import { platformAlertText, type Words } from '@/lib/support/describe';
import { isolateLtr } from '@/lib/text/direction';
import { platformLine } from '../audit/lines';
import { endSession } from './actions';

type Part = { t: Translate; zone: string; found: SecurityOverview };

export default async function SecurityPage() {
  const staff = await requirePlatform('security.view');
  const [t, messages] = await Promise.all([getT(), getMessages()]);
  const zone = zoneOf(t.locale);
  const { found } = await read(staff, securityOverview);
  if (!found) return <NoPermissionState t={t} level={1} />;
  const { today, alerts, signIns, names } = found;
  const part = { t, zone, found };
  const words: Words = { log: 'platform', t, messages, zone, names };
  return (
    <div className="grid gap-10">
      <PageHead
        title={t('platformSupport.security.title')}
        text={t('platformSupport.security.text')}
      />
      <p className="flex flex-wrap gap-x-3">
        <span className="text-secondary">{t('platformSupport.security.today')}</span>
        <span>{t('platformSupport.security.todayGood', { count: today.good })}</span>
        <span>{t('platformSupport.security.todayBad', { count: today.bad })}</span>
      </p>
      <Section title={t('platformSupport.security.alertsTitle')}>
        {alerts.length === 0 && <None text={t('platformSupport.security.alertsNone')} />}
        <ul className="grid gap-3">
          {alerts.map(({ kind, data, createdAt, people }, place) => (
            <li key={place} className="grid gap-1 border-b border-border pb-3">
              <p className="wrap-anywhere">
                {mixed(
                  platformAlertText(messages, kind, data) ??
                    t('platformSupport.security.unknownAlert', { kind: isolateLtr(kind) }),
                )}
              </p>
              <p className="flex flex-wrap gap-x-3 text-sm text-secondary">
                <span className="wrap-anywhere">
                  {t('platformSupport.security.alertsFor', {
                    people: new Intl.ListFormat(t.locale).format(people),
                  })}
                </span>
                <DateText value={createdAt} zone={zone} t={t} withTime />
              </p>
            </li>
          ))}
        </ul>
      </Section>
      <Section
        title={t('platformSupport.security.signInsTitle')}
        actions={
          mayPlatform(staff.role, 'audit.view') && (
            <TextLink href="/admin/audit">{t('platformSupport.security.signInsAll')}</TextLink>
          )
        }
      >
        {signIns.length === 0 ? (
          <None text={t('platformSupport.security.signInsNone')} />
        ) : (
          <LogList
            t={t}
            zone={zone}
            label={t('platformSupport.security.signInsTitle')}
            lines={signIns.map((row) => platformLine(words, row))}
          />
        )}
      </Section>
      <Sessions {...part} own={staff.sessionId} />
      <Emergency {...part} />
      <Counters {...part} />
    </div>
  );
}

const None = ({ text }: { text: string }) => <p className="text-sm text-secondary">{text}</p>;

function Sessions({ t, zone, found, own }: Part & { own: string }) {
  return (
    <Section
      title={t('platformSupport.security.sessionsTitle')}
      text={t('platformSupport.security.sessionsText')}
    >
      <Table
        caption={t('platformSupport.security.sessionsCaption')}
        rows={found.sessions}
        rowKey={({ sessionId }) => sessionId}
        columns={[
          {
            key: 'person',
            header: t('platformSupport.security.person'),
            cell: ({ person }) => (
              <>
                <bdi>{person.name}</bdi> ({t(`platform.roles.${person.role}`)})
              </>
            ),
          },
          {
            key: 'device',
            header: t('platformSupport.security.device'),
            cell: ({ name, sessionId }) => (
              <>
                <bdi>{name ?? t('platformSupport.security.unknownDevice')}</bdi>{' '}
                {sessionId === own && <Badge>{t('platformSupport.security.this')}</Badge>}
              </>
            ),
          },
          {
            key: 'address',
            header: t('platformSupport.security.address'),
            cell: ({ address }) => <Address t={t} address={address} />,
          },
          {
            key: 'since',
            header: t('platformSupport.security.since'),
            cell: ({ createdAt }) => <DateText value={createdAt} zone={zone} t={t} withTime />,
          },
          {
            key: 'seen',
            header: t('platformSupport.security.seen'),
            cell: ({ lastSeenAt }) => <DateText value={lastSeenAt} zone={zone} t={t} withTime />,
          },
          ...(found.canEndSessions
            ? [
                {
                  key: 'actions',
                  header: t('platformSupport.security.actions'),
                  cell: ({ sessionId, person }: SecurityOverview['sessions'][number]) =>
                    // The own session ends with the button at the top of every page.
                    sessionId !== own && (
                      <AskFirst
                        label={t('platformSupport.security.end')}
                        fullLabel={t('platformSupport.security.endOf', { person: person.name })}
                        title={t('platformSupport.security.endTitle', { person: person.name })}
                        text={t('platformSupport.security.endText')}
                        done={t('platformSupport.security.ended')}
                        action={endSession.bind(null, sessionId)}
                      />
                    ),
                },
              ]
            : []),
        ]}
      />
    </Section>
  );
}

const Address = ({ t, address }: { t: Translate; address: string | null }) =>
  address ? <Ltr>{address}</Ltr> : t('platformSupport.security.unknownAddress');

const Emergency = ({ t, zone, found }: Part) => (
  <Section title={t('platformSupport.security.emergencyTitle')}>
    {found.emergency.length === 0 ? (
      <None text={t('platformSupport.security.emergencyNone')} />
    ) : (
      <Table
        caption={t('platformSupport.security.emergencyCaption')}
        rows={found.emergency}
        rowKey={({ id }) => id}
        columns={[
          {
            key: 'since',
            header: t('platformSupport.security.since'),
            cell: ({ createdAt }) => <DateText value={createdAt} zone={zone} t={t} withTime />,
          },
          {
            key: 'device',
            header: t('platformSupport.security.device'),
            cell: ({ name }) => <bdi>{name ?? t('platformSupport.security.unknownDevice')}</bdi>,
          },
          {
            key: 'address',
            header: t('platformSupport.security.address'),
            cell: ({ address }) => <Address t={t} address={address} />,
          },
          {
            key: 'state',
            header: t('platformSupport.security.state'),
            cell: ({ isLive, endedAt }) =>
              isLive ? (
                <Badge tone="danger">{t('platformSupport.security.emergencyOpen')}</Badge>
              ) : endedAt ? (
                <>
                  {t('platformSupport.security.emergencyEnded')}{' '}
                  <DateText value={endedAt} zone={zone} t={t} withTime />
                </>
              ) : (
                t('platformSupport.security.emergencyOver')
              ),
          },
        ]}
      />
    )}
  </Section>
);

const Counters = ({ t, zone, found }: Part) => (
  <Section
    title={t('platformSupport.security.countersTitle')}
    text={t('platformSupport.security.countersText')}
  >
    {found.counters.length === 0 ? (
      <None text={t('platformSupport.security.countersNone')} />
    ) : (
      <Table
        caption={t('platformSupport.security.countersCaption')}
        rows={found.counters}
        rowKey={({ count, expiresAt }) => `${count}-${expiresAt.getTime()}`}
        columns={[
          {
            key: 'count',
            header: t('platformSupport.security.count'),
            cell: ({ count }) => <NumberText value={count} t={t} />,
          },
          {
            key: 'until',
            header: t('platformSupport.security.until'),
            cell: ({ expiresAt }) => <DateText value={expiresAt} zone={zone} t={t} withTime />,
          },
        ]}
      />
    )}
  </Section>
);
