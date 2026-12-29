import { read } from '@/app/admin/run';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { Table } from '@/components/ui/table';
import { Ltr, NumberText } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import { mayPlatform } from '@/lib/platform/actions';
import { readIncidents } from '@/lib/platform/operations/events';
import { readConnections, readHealth } from '@/lib/platform/product/health';
import { requirePlatform } from '@/lib/platform/server';
import type { QueueCounts } from '@/worker/heartbeat';
import { Facts, PageHead, ProvedDialog, When } from '../businesses/parts/shared';
import { retryEvents } from './actions';
import { Incidents } from './incidents';

const SERVICES = ['database', 'redis', 'storage'] as const;

/** Whether everything runs, in words and numbers. Reasons and addresses are only in the log. */
export default async function HealthPage() {
  const staff = await requirePlatform('health.view');
  const { found } = await read(staff, async (scope) => ({
    ...(await readHealth(scope)),
    incidents: await readIncidents(scope),
    connections: await readConnections(scope),
  }));
  if (!found) return null;
  const t = await getT();
  const { services, worker, waitingEvents, deadEvents, version } = found;
  const works = (isWell: boolean) => (
    <Badge tone={isWell ? 'success' : 'danger'}>
      {t(isWell ? 'platformBusiness.health.works' : 'platformBusiness.health.down')}
    </Badge>
  );
  return (
    <div className="grid max-w-3xl gap-10">
      <PageHead
        title={t('platformBusiness.health.title')}
        text={t('platformBusiness.health.text')}
        actions={
          <ButtonLink href="/admin/health" prefetch={false}>
            {t('platformBusiness.health.again')}
          </ButtonLink>
        }
      />
      <Incidents found={found.incidents} t={t} />
      <Section title={t('platformBusiness.health.services')}>
        <Facts
          rows={[
            ...SERVICES.map(
              (name) =>
                [
                  t(`platformBusiness.health.names.${name}`),
                  works(services[name] === 'ok'),
                ] as const,
            ),
            [t('platformBusiness.health.worker'), works(Boolean(worker?.workers))],
            [
              t('platformBusiness.health.beat'),
              worker?.lastSeenAt ? (
                <When key="w" at={worker.lastSeenAt} t={t} />
              ) : (
                t('platformBusiness.unknown')
              ),
            ],
            [t('platformBusiness.health.version'), <Ltr key="v">{version}</Ltr>],
          ]}
        />
      </Section>
      <Section
        title={t('platformBusiness.health.connections')}
        text={t('platformBusiness.health.connectionsText')}
      >
        <Facts
          rows={found.connections.map(
            ({ name, state }) =>
              [
                t(`platformBusiness.health.joined.${name}`),
                <Badge
                  key={name}
                  tone={state === 'live' ? 'success' : state === 'test' ? 'warning' : 'neutral'}
                >
                  {t(`platformBusiness.health.joinedStates.${state}`)}
                </Badge>,
              ] as const,
          )}
        />
      </Section>
      <Section
        title={t('platformBusiness.health.events')}
        text={t('platformBusiness.health.eventsText')}
      >
        <p className="flex flex-wrap items-center gap-2 text-sm">
          {t('platformBusiness.health.waiting', { count: waitingEvents.total })}
          {waitingEvents.oldest && (
            <span>
              {t('platformBusiness.health.oldest')} <When at={waitingEvents.oldest} t={t} />
            </span>
          )}
        </p>
        <p className="flex flex-wrap items-center gap-2 text-sm">
          {deadEvents === null
            ? t('platformBusiness.unknown')
            : t('platformBusiness.health.dead', { count: deadEvents })}
        </p>
        {Boolean(deadEvents) && mayPlatform(staff.role, 'jobs.retry') && (
          <div>
            <ProvedDialog
              staff={staff}
              here="/admin/health"
              label={t('platformOperations.incidents.retry')}
              title={t('platformOperations.incidents.retryTitle')}
              text={t('platformOperations.incidents.retryText')}
              submit={t('platformOperations.incidents.retry')}
              done={t('platformOperations.incidents.retried')}
              action={retryEvents}
            />
          </div>
        )}
      </Section>
      <Section title={t('platformBusiness.health.jobs')}>
        {worker?.queues ? (
          <Table<QueueCounts>
            caption={t('platformBusiness.health.jobs')}
            rows={worker.queues}
            rowKey={(queue) => queue.name}
            columns={[
              {
                key: 'name',
                header: t('platformBusiness.health.queue'),
                cell: (queue) => <Ltr>{queue.name}</Ltr>,
              },
              ...(['waiting', 'active', 'delayed', 'failed'] as const).map((state) => ({
                key: state,
                header: t(`platformBusiness.health.states.${state}`),
                numeric: true,
                cell: (queue: QueueCounts) => <NumberText value={queue[state]} t={t} />,
              })),
            ]}
          />
        ) : (
          <p className="text-sm text-secondary">{t('platformBusiness.health.noCounts')}</p>
        )}
      </Section>
    </div>
  );
}
