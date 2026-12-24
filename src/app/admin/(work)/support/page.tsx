import type { ReactNode } from 'react';
import { ActButton } from '@/app/app/account/parts/act-button';
import { AskFirst } from '@/app/app/account/parts/ask-first';
import { zoneOf } from '@/app/app/account/work';
import { PageHead } from '@/app/app/staff/parts';
import { read } from '@/app/admin/run';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { NoPermissionState } from '@/components/ui/states';
import { Table, type Column } from '@/components/ui/table';
import { DateText } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import type { Translate } from '@/lib/i18n/translate';
import { mayPlatform } from '@/lib/platform/actions';
import { requirePlatform } from '@/lib/platform/server';
import { listSupport, type SupportList } from '@/lib/platform/support';
import { end, take } from './actions';

type Live = SupportList['mine'][number];
type Past = SupportList['past'][number];

export default async function SupportPage() {
  const staff = await requirePlatform('support.view');
  const t = await getT();
  const { found } = await read(staff, listSupport);
  if (!found) return <NoPermissionState t={t} level={1} />;
  const { mine, free, others, past } = found;
  const live = liveColumns(t);
  return (
    <div className="grid gap-10">
      <PageHead
        title={t('platformSupport.access.title')}
        text={t('platformSupport.access.text')}
        actions={
          mayPlatform(staff.role, 'support.request') && (
            <ButtonLink href="/admin/support/new" variant="primary">
              {t('platformSupport.access.ask')}
            </ButtonLink>
          )
        }
      />
      <Section title={t('platformSupport.access.mineTitle')}>
        {mine.length === 0 ? (
          <p className="text-sm text-secondary">{t('platformSupport.access.mineNone')}</p>
        ) : (
          <Table
            caption={t('platformSupport.access.mineTitle')}
            rows={mine}
            rowKey={({ id }) => id}
            columns={live}
          />
        )}
      </Section>
      {free.length > 0 && (
        <Section
          title={t('platformSupport.access.freeTitle')}
          text={t('platformSupport.access.freeText')}
        >
          <Table
            caption={t('platformSupport.access.freeTitle')}
            rows={free}
            rowKey={({ id }) => id}
            columns={live}
          />
        </Section>
      )}
      {others.length > 0 && (
        <Section title={t('platformSupport.access.othersTitle')}>
          <Table
            caption={t('platformSupport.access.othersTitle')}
            rows={others}
            rowKey={({ id }) => id}
            columns={[live[0]!, personColumn(t), ...live.slice(1)]}
          />
        </Section>
      )}
      {past.length > 0 && (
        <Section title={t('platformSupport.access.pastTitle')}>
          <Table
            caption={t('platformSupport.access.pastTitle')}
            rows={past}
            rowKey={({ id }) => id}
            columns={pastColumns(t)}
          />
        </Section>
      )}
    </div>
  );
}

const businessColumn = (t: Translate): Column<Past> => ({
  key: 'business',
  header: t('platformSupport.access.business'),
  cell: ({ business }) => <bdi className="wrap-anywhere">{business.name}</bdi>,
});
const personColumn = (t: Translate): Column<Past> => ({
  key: 'person',
  header: t('platformSupport.access.person'),
  cell: ({ staffName }) => <bdi>{staffName ?? t('platformSupport.access.nobody')}</bdi>,
});
const wishColumns = (t: Translate): Column<Past>[] => [
  {
    key: 'reason',
    header: t('platformSupport.access.reason'),
    cell: ({ reason }) => <bdi className="wrap-anywhere">{reason}</bdi>,
  },
  {
    key: 'scope',
    header: t('platformSupport.access.permission'),
    cell: ({ scope }) => t(`support.scopes.${scope}`),
  },
];

const liveColumns = (t: Translate): Column<Live>[] => [
  businessColumn(t),
  ...wishColumns(t),
  {
    key: 'state',
    header: t('platformSupport.access.state'),
    cell: ({ status, hours, endsAt }): ReactNode =>
      status === 'open' ? (
        <>
          {t('platformSupport.access.openUntil')}{' '}
          <DateText value={endsAt!} zone={zoneOf(t.locale)} t={t} withTime />
        </>
      ) : (
        t('platformSupport.access.waiting', { hours: t('support.hours', { count: hours }) })
      ),
  },
  {
    key: 'actions',
    header: t('platformSupport.access.actions'),
    cell: (row) => <Actions t={t} row={row} />,
  },
];

function Actions({ t, row }: { t: Translate; row: Live }) {
  const { id, status, canTake, canEnter, canEnd } = row;
  const business = row.business.name;
  const isOpen = status === 'open';
  return (
    <div className="flex flex-wrap items-start gap-2">
      {canEnter && (
        // Every look into a business is a line in the log of its owner: never load it in advance.
        <ButtonLink
          href={`/admin/support/${id}`}
          prefetch={false}
          aria-label={t('platformSupport.access.enterOf', { business })}
        >
          {t('platformSupport.access.enter')}
        </ButtonLink>
      )}
      {canTake && (
        <ActButton
          action={take.bind(null, id)}
          label={t('platformSupport.access.take')}
          fullLabel={t('platformSupport.access.takeOf', { business })}
        />
      )}
      {canEnd && (
        <AskFirst
          label={t(`platformSupport.access.${isOpen ? 'end' : 'withdraw'}`)}
          fullLabel={t(`platformSupport.access.${isOpen ? 'endOf' : 'withdrawOf'}`, { business })}
          title={t(`platformSupport.access.${isOpen ? 'endTitle' : 'withdrawTitle'}`, { business })}
          text={t(`platformSupport.access.${isOpen ? 'endText' : 'withdrawText'}`)}
          done={t(`platformSupport.access.${isOpen ? 'ended' : 'withdrawn'}`)}
          action={end.bind(null, id)}
        />
      )}
    </div>
  );
}

const pastColumns = (t: Translate): Column<Past>[] => [
  businessColumn(t),
  personColumn(t),
  ...wishColumns(t),
  {
    key: 'state',
    header: t('platformSupport.access.state'),
    cell: ({ status }) => <Badge>{t(`support.statuses.${status}`)}</Badge>,
  },
  {
    key: 'asked',
    header: t('platformSupport.access.asked'),
    cell: ({ createdAt }) => <DateText value={createdAt} zone={zoneOf(t.locale)} t={t} withTime />,
  },
];
