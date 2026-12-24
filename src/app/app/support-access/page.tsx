import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card, Section } from '@/components/ui/card';
import { CursorNav } from '@/components/ui/cursor-nav';
import { SubmitButton } from '@/components/ui/form';
import { EmptyState, NoPermissionState } from '@/components/ui/states';
import { Table } from '@/components/ui/table';
import { TextArea } from '@/components/ui/text-field';
import { DateText } from '@/components/ui/values';
import { requireMember } from '@/lib/accounts/server';
import type { SupportScope } from '@/lib/db';
import { getT } from '@/lib/i18n/server';
import type { Translate } from '@/lib/i18n/translate';
import { HOURS, supportPage, type SupportPage } from '@/lib/support/access';
import { VISITS, type Visit } from '@/lib/support/visits';
import { AskFirst } from '../account/parts/ask-first';
import { ToastForm } from '../account/parts/toast-form';
import { PageHead } from '../staff/parts';
import { proofPage, read } from '../staff/server';
import { accept, end, open, refuse } from './actions';
import { GivenFields, type GivenOptions } from './fields';
import { Until } from './until';
import { businessZone, HERE, one } from './work';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
type Row = SupportPage['waiting'][number];
type Shared = { t: Translate; zone: string; canDecide: boolean };

const optionsFor = (t: Translate, longest: number, widest: SupportScope): GivenOptions => ({
  hours: [...new Set([...HOURS.filter((hours) => hours < longest), longest])].map((hours) => ({
    value: String(hours),
    label: t('support.hours', { count: hours }),
  })),
  scopes: (['read', 'write'] as const)
    .filter((scope) => scope === 'read' || widest === 'write')
    .map((scope) => ({
      value: scope,
      label: t(`support.scopes.${scope}`),
      detail: t(`support.form.${scope}Text`),
    })),
});

export default async function SupportAccessPage({ searchParams }: Props) {
  const member = await requireMember();
  const [t, query] = await Promise.all([getT(), searchParams]);
  const marks = { older: one(query, 'older'), newer: one(query, 'newer') };
  const { found } = await read(member, (scope) => supportPage(scope, marks));
  if (!found) {
    return (
      <NoPermissionState
        t={t}
        level={1}
        action={<ButtonLink href="/app">{t('ui.backToToday')}</ButtonLink>}
      />
    );
  }
  const { canDecide } = found;
  const shared = { t, canDecide, zone: await businessZone(member) };
  const isProved = member.person.provedNow;
  return (
    <div className="grid gap-10">
      <PageHead title={t('support.page.title')} text={t('support.page.text')} />
      {!canDecide && <p className="text-sm text-secondary">{t('support.page.onlyOwner')}</p>}
      {found.waiting.length > 0 && (
        <Section title={t(`support.page.waitingTitle${canDecide ? '' : 'Others'}`)}>
          {canDecide && !isProved && <Prove t={t} />}
          <ul className="grid gap-4">
            {found.waiting.map((row) => (
              <li key={row.id}>
                <Request {...shared} row={row} isProved={isProved} />
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section title={t('support.page.openTitle')}>
        {found.open.length === 0 && (
          <p className="text-sm text-secondary">{t('support.page.openNone')}</p>
        )}
        <ul className="grid gap-3">
          {found.open.map((row) => (
            <Until key={row.id} end={row.endsAt!.toISOString()}>
              <li>
                <OpenOne {...shared} row={row} />
              </li>
            </Until>
          ))}
        </ul>
      </Section>
      {canDecide && (
        <Section title={t('support.form.openTitle')} text={t('support.form.openText')}>
          {isProved ? <OpenForm t={t} /> : found.waiting.length === 0 && <Prove t={t} />}
        </Section>
      )}
      {found.past.length > 0 && <Past {...shared} rows={found.past} />}
      <Visits {...shared} visits={found.visits} />
    </div>
  );
}

/** Before the forms that would be refused, so that nothing typed is lost. */
function Prove({ t }: { t: Translate }) {
  return (
    <div className="grid justify-items-start gap-3 rounded-md bg-surface-2 p-4">
      <p className="text-sm">{t('support.form.proveText')}</p>
      <ButtonLink href={proofPage(HERE)}>{t('support.form.prove')}</ButtonLink>
    </div>
  );
}

function Facts({ rows }: { rows: { name: string; value: React.ReactNode }[] }) {
  return (
    <dl className="grid gap-1.5 text-sm">
      {rows.map(({ name, value }) => (
        <div key={name} className="flex flex-wrap gap-x-2">
          <dt className="text-secondary">{name}:</dt>
          <dd className="min-w-0 wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Request(props: Shared & { row: Row; isProved: boolean }) {
  const { t, zone, canDecide, row, isProved } = props;
  const { id, scope, hours, reason, createdAt } = row;
  const person = row.staffName ?? '';
  return (
    <Card className={canDecide ? 'grid gap-4 border-s-4 border-s-waiting' : 'grid gap-4'}>
      <h3 className="text-md font-bold wrap-anywhere">{t('support.page.asks', { person })}</h3>
      <Facts
        rows={[
          { name: t('support.page.reason'), value: <bdi>{reason}</bdi> },
          { name: t('support.page.wants'), value: t(`support.scopes.${scope}`) },
          { name: t('support.page.time'), value: t('support.hours', { count: hours }) },
          {
            name: t('support.page.asked'),
            value: <DateText value={createdAt} zone={zone} t={t} withTime />,
          },
        ]}
      />
      {canDecide && isProved && (
        <ToastForm action={accept.bind(null, id)} done={t('support.form.accepted')}>
          <GivenFields
            options={optionsFor(t, hours, scope)}
            hours={String(hours)}
            texts={{
              hours: t('support.form.hours'),
              hoursHint: t('support.form.hoursLess'),
              scope: t('support.form.scope'),
            }}
          />
          <div>
            <SubmitButton>{t('support.form.accept')}</SubmitButton>
          </div>
        </ToastForm>
      )}
      {canDecide && (
        <div>
          <AskFirst
            label={t('support.form.refuse')}
            title={t('support.form.refuseTitle', { person })}
            text={t('support.form.refuseText')}
            done={t('support.form.refused')}
            action={refuse.bind(null, id)}
          />
        </div>
      )}
    </Card>
  );
}

function OpenOne({ t, zone, canDecide, row }: Shared & { row: Row }) {
  const { id, staffName, scope, reason, endsAt } = row;
  return (
    <Card className="flex flex-wrap items-start gap-3">
      <div className="grid min-w-0 grow basis-56 gap-2">
        <h3 className="text-md font-bold wrap-anywhere">
          {staffName ?? t('support.page.notTaken')}
        </h3>
        <Facts
          rows={[
            { name: t('support.page.wants'), value: t(`support.scopes.${scope}`) },
            {
              name: t('support.page.until'),
              value: <DateText value={endsAt!} zone={zone} t={t} withTime />,
            },
            { name: t('support.page.reason'), value: <bdi>{reason}</bdi> },
          ]}
        />
      </div>
      {canDecide && (
        <AskFirst
          label={t('support.form.end')}
          fullLabel={staffName ? t('support.form.endOf', { person: staffName }) : undefined}
          title={t('support.form.endTitle')}
          text={t('support.form.endText')}
          done={t('support.form.ended')}
          action={end.bind(null, id)}
        />
      )}
    </Card>
  );
}

function OpenForm({ t }: { t: Translate }) {
  return (
    <div className="max-w-lg">
      <ToastForm action={open} done={t('support.form.opened')} clear>
        <TextArea
          name="reason"
          label={t('support.form.reason')}
          hint={t('support.form.reasonHint')}
          maxLength={500}
          rows={3}
          required
        />
        <GivenFields
          options={optionsFor(t, HOURS.at(-1)!, 'write')}
          hours="4"
          texts={{ hours: t('support.form.hours'), scope: t('support.form.scope') }}
        />
        <div>
          <SubmitButton variant="secondary">{t('support.form.open')}</SubmitButton>
        </div>
      </ToastForm>
    </div>
  );
}

function Past({ t, zone, rows }: Shared & { rows: Row[] }) {
  return (
    <Section title={t('support.page.pastTitle')}>
      <Table
        caption={t('support.page.pastCaption')}
        rows={rows}
        rowKey={({ id }) => id}
        columns={[
          {
            key: 'person',
            header: t('support.page.person'),
            cell: ({ staffName }) => <bdi>{staffName ?? t('support.page.notTaken')}</bdi>,
          },
          {
            key: 'reason',
            header: t('support.page.reason'),
            cell: ({ reason }) => <bdi className="wrap-anywhere">{reason}</bdi>,
          },
          {
            key: 'scope',
            header: t('support.page.wants'),
            cell: ({ scope }) => t(`support.scopes.${scope}`),
          },
          {
            key: 'state',
            header: t('support.page.state'),
            cell: ({ status }) => <Badge>{t(`support.statuses.${status}`)}</Badge>,
          },
          {
            key: 'when',
            header: t('support.page.when'),
            cell: ({ endedAt, endsAt, createdAt }) => (
              <DateText value={endedAt ?? endsAt ?? createdAt} zone={zone} t={t} withTime />
            ),
          },
        ]}
      />
    </Section>
  );
}

const isVisit = (what: string): what is Visit => (VISITS as readonly string[]).includes(what);

function Visits({ t, zone, visits }: Shared & Pick<SupportPage, 'visits'>) {
  const { rows, older, newer } = visits;
  return (
    <Section title={t('support.page.visitsTitle')} text={t('support.page.visitsText')}>
      {rows.length === 0 ? (
        <EmptyState
          title={t('support.page.visitsNoneTitle')}
          text={t('support.page.visitsNoneText')}
        />
      ) : (
        <Table
          caption={t('support.page.visitsCaption')}
          rows={rows}
          rowKey={({ id }) => id}
          columns={[
            {
              key: 'person',
              header: t('support.page.person'),
              cell: ({ staffName }) => <bdi>{staffName}</bdi>,
            },
            {
              key: 'what',
              header: t('support.page.what'),
              cell: ({ what }) =>
                isVisit(what) ? t(`support.visits.${what}`) : t('support.page.unknownVisit'),
            },
            {
              key: 'when',
              header: t('support.page.when'),
              cell: ({ createdAt }) => <DateText value={createdAt} zone={zone} t={t} withTime />,
            },
          ]}
        />
      )}
      {(older || newer) && (
        <CursorNav
          t={t}
          previous={newer && `${HERE}?newer=${newer}`}
          next={older && `${HERE}?older=${older}`}
        />
      )}
    </Section>
  );
}
