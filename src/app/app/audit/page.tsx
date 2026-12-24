import { ButtonLink } from '@/components/ui/button';
import { CursorNav } from '@/components/ui/cursor-nav';
import { DateRangeField } from '@/components/ui/date/date-range-field';
import { EmptyState, NoPermissionState } from '@/components/ui/states';
import { SelectField } from '@/components/ui/text-field';
import { requireMember } from '@/lib/accounts/server';
import { KINDS_OF_ACTOR, peopleInAudit, searchAudit, type AuditRow } from '@/lib/audit/search';
import { getMessages, getT } from '@/lib/i18n/server';
import type { Translate } from '@/lib/i18n/translate';
import {
  actionText,
  AREA_GROUPS,
  AREAS,
  changesOf,
  isAreaGroup,
  targetName,
  type Words,
} from '@/lib/support/describe';
import { isolateLtr } from '@/lib/text/direction';
import { nameText, PageHead } from '../staff/parts';
import { read } from '../staff/server';
import { businessZone, one } from '../support-access/work';
import { addressWith, FilterForm } from './filter-form';
import { LogList, type LogLine } from './log-list';
import { readPeriod } from './period';

const HERE = '/app/audit';
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function AuditPage({ searchParams }: Props) {
  const member = await requireMember();
  const [t, messages, query] = await Promise.all([getT(), getMessages(), searchParams]);
  const zone = await businessZone(member);
  const [who, kind] = [one(query, 'who'), one(query, 'kind')];
  const [periodFrom, periodTo] = [one(query, 'periodFrom'), one(query, 'periodTo')];
  const { range, isWrong, ...times } = readPeriod(
    { from: periodFrom, to: periodTo },
    t.locale,
    zone,
  );
  const { found } = await read(member, async (scope) => ({
    people: await peopleInAudit(scope),
    page: await searchAudit(scope, {
      ...times,
      who,
      areas: isAreaGroup(kind) ? AREAS[kind] : undefined,
      older: one(query, 'older'),
      newer: one(query, 'newer'),
    }),
  }));
  if (!found) {
    return (
      <NoPermissionState
        t={t}
        level={1}
        action={<ButtonLink href="/app">{t('ui.backToToday')}</ButtonLink>}
      />
    );
  }
  const { people, page } = found;
  const filters = { who, kind, periodFrom, periodTo };
  const isFiltered = Object.values(filters).some(Boolean);
  const words: Words = { log: 'business', t, messages, zone, names: page.names };
  return (
    <div className="grid gap-6">
      <PageHead title={t('support.audit.title')} text={t('support.audit.text')} />
      <FilterForm
        action={HERE}
        label={t('support.audit.title')}
        show={t('support.audit.show')}
        clear={t('support.audit.clear')}
        isFiltered={isFiltered}
      >
        <SelectField
          name="who"
          label={t('support.audit.who')}
          defaultValue={who ?? ''}
          options={[
            { value: '', label: t('support.audit.everybody') },
            ...people.map(({ userId, name, phone }) => ({
              value: `user:${userId}`,
              label: nameText(t, name, phone),
            })),
            ...KINDS_OF_ACTOR.map((name) => ({
              value: name,
              label: t(`support.audit.actors.${name}`),
            })),
          ]}
        />
        <SelectField
          name="kind"
          label={t('support.audit.kind')}
          defaultValue={kind ?? ''}
          options={[
            { value: '', label: t('support.audit.allKinds') },
            ...AREA_GROUPS.map((name) => ({
              value: name,
              label: t(`support.audit.kinds.${name}`),
            })),
          ]}
        />
        <DateRangeField
          name="period"
          label={t('support.audit.period')}
          zone={zone}
          defaultValue={range}
          error={isWrong ? t('support.audit.periodWrong') : undefined}
        />
      </FilterForm>
      {page.rows.length === 0 ? (
        <EmptyState
          title={t(isFiltered ? 'support.audit.noMatchTitle' : 'support.audit.noneTitle')}
          text={t(isFiltered ? 'support.audit.noMatchText' : 'support.audit.noneText')}
        />
      ) : (
        <LogList
          t={t}
          zone={zone}
          label={t('support.audit.list')}
          lines={page.rows.map((row) => lineOf(words, row))}
        />
      )}
      {(page.older || page.newer) && (
        <CursorNav
          t={t}
          previous={page.newer && addressWith(HERE, { ...filters, newer: page.newer })}
          next={page.older && addressWith(HERE, { ...filters, older: page.older })}
        />
      )}
    </div>
  );
}

function whoText(t: Translate, names: Words['names'], row: AuditRow): string {
  const name = names.get(row.actorId);
  switch (row.actorType) {
    case 'user':
      return name ?? t('support.audit.actors.user');
    case 'support':
      return name
        ? t('support.audit.supportPerson', { person: name })
        : t('support.audit.actors.support');
    case 'agent':
      return t('support.audit.actors.agent');
    default:
      return t('support.audit.actors.system');
  }
}

const lineOf = (words: Words, row: AuditRow): LogLine => ({
  id: row.id,
  who: whoText(words.t, words.names, row),
  what:
    actionText(words.messages, 'business', row.action) ??
    words.t('support.audit.unknown', { code: isolateLtr(row.action) }),
  target: targetName(words, row),
  time: row.createdAt,
  changes: changesOf(words, row),
});
