import { addressWith, FilterForm } from '@/app/app/audit/filter-form';
import { LogList } from '@/app/app/audit/log-list';
import { readPeriod } from '@/app/app/audit/period';
import { zoneOf } from '@/app/app/account/work';
import { PageHead } from '@/app/app/staff/parts';
import { one } from '@/app/app/support-access/work';
import { read } from '@/app/admin/run';
import { CursorNav } from '@/components/ui/cursor-nav';
import { DateRangeField } from '@/components/ui/date/date-range-field';
import { EmptyState, NoPermissionState } from '@/components/ui/states';
import { SelectField, TextField } from '@/components/ui/text-field';
import { getMessages, getT } from '@/lib/i18n/server';
import { isBusinessId, searchPlatformAudit, staffInAudit } from '@/lib/platform/security/audit';
import { requirePlatform } from '@/lib/platform/server';
import { actionsWithText, actionText, type Words } from '@/lib/support/describe';
import { platformLine } from './lines';

const HERE = '/admin/audit';
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function PlatformAuditPage({ searchParams }: Props) {
  const staff = await requirePlatform('audit.view');
  const [t, messages, query] = await Promise.all([getT(), getMessages(), searchParams]);
  const zone = zoneOf(t.locale);
  const [person, action] = [one(query, 'person'), one(query, 'action')];
  const business = one(query, 'business')?.trim().toLowerCase();
  const [periodFrom, periodTo] = [one(query, 'periodFrom'), one(query, 'periodTo')];
  const { range, isWrong, ...times } = readPeriod(
    { from: periodFrom, to: periodTo },
    t.locale,
    zone,
  );
  const { found } = await read(staff, async (scope) => ({
    people: await staffInAudit(scope),
    page: await searchPlatformAudit(scope, {
      ...times,
      staffId: person,
      action,
      businessId: business,
      older: one(query, 'older'),
      newer: one(query, 'newer'),
    }),
  }));
  if (!found) return <NoPermissionState t={t} level={1} />;
  const { people, page } = found;
  const filters = { person, action, business, periodFrom, periodTo };
  const words: Words = { log: 'platform', t, messages, zone, names: page.names };
  return (
    <div className="grid gap-6">
      <PageHead title={t('platformSupport.audit.title')} text={t('platformSupport.audit.text')} />
      <FilterForm
        action={HERE}
        label={t('platformSupport.audit.title')}
        show={t('support.audit.show')}
        clear={t('support.audit.clear')}
        isFiltered={Object.values(filters).some(Boolean)}
      >
        <SelectField
          name="person"
          label={t('platformSupport.audit.person')}
          defaultValue={person ?? ''}
          options={[
            { value: '', label: t('platformSupport.audit.everybody') },
            ...people.map(({ id, name }) => ({ value: id, label: name })),
          ]}
        />
        <SelectField
          name="action"
          label={t('platformSupport.audit.action')}
          defaultValue={action ?? ''}
          options={[
            { value: '', label: t('platformSupport.audit.allActions') },
            ...actionsWithText(messages, 'platform').map((code) => ({
              value: code,
              label: actionText(messages, 'platform', code)!,
            })),
          ]}
        />
        <TextField
          name="business"
          kind="code"
          label={t('platformSupport.audit.business')}
          hint={t('platformSupport.audit.businessHint')}
          error={
            business && !isBusinessId(business)
              ? t('platformSupport.audit.businessWrong')
              : undefined
          }
          defaultValue={business}
          maxLength={36}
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
          title={t('platformSupport.audit.noneTitle')}
          text={t('platformSupport.audit.noneText')}
        />
      ) : (
        <LogList
          t={t}
          zone={zone}
          label={t('support.audit.list')}
          lines={page.rows.map((row) => platformLine(words, row))}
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
