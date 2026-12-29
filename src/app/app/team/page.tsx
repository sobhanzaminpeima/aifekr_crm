import { ToastForm } from '@/app/app/account/parts/toast-form';
import { Section } from '@/components/ui/card';
import { SubmitButton } from '@/components/ui/form';
import { Table } from '@/components/ui/table';
import { SelectField, TextArea } from '@/components/ui/text-field';
import { DateText, NumberText } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import { MAX_THANKS, readTeam } from '@/lib/team';
import { localDigits } from '@/lib/text/digits';
import { monthName, partsOf } from '@/lib/time';
import { Blocked } from '../settings/blocked';
import { look } from '../settings/work';
import { say } from './actions';

const DONE = ['customers', 'deals', 'tasks', 'talks'] as const;

/** Thanks between colleagues, and what the team has done in the last months. */
export default async function TeamPage() {
  const { why, found } = await look(async (s) => ({
    ...(await readTeam(s)),
    business: s.businessId,
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { people, thanks, months, place, business } = found;
  const nameOf = ({ role, user }: Pick<(typeof people)[number], 'role' | 'user'>) =>
    user.name ?? t(`roles.${role}`);
  const kinds = DONE.filter((kind) => months[0]?.[kind] !== null);
  return (
    <div className="grid max-w-3xl min-w-0 gap-8">
      <header className="grid gap-1">
        <h1 className="text-xl">{t('care.team.title')}</h1>
        <p className="text-secondary">{t('care.team.text')}</p>
      </header>
      <Section title={t('care.team.say')}>
        {people.length === 0 ? (
          <p className="text-sm text-secondary">{t('care.team.alone')}</p>
        ) : (
          <div className="max-w-lg">
            <ToastForm action={say.bind(null, business)} done={t('care.team.done')} clear>
              <SelectField
                name="toId"
                label={t('care.team.who')}
                options={people.map((one) => ({ value: one.id, label: nameOf(one) }))}
                required
              />
              <TextArea
                name="text"
                label={t('care.team.what')}
                hint={t('care.team.whatHint')}
                rows={2}
                maxLength={MAX_THANKS}
                required
              />
              <div>
                <SubmitButton>{t('care.team.send')}</SubmitButton>
              </div>
            </ToastForm>
          </div>
        )}
      </Section>
      <Section title={t('care.team.thanks')}>
        {thanks.length === 0 ? (
          <p className="text-sm text-secondary">{t('care.team.none')}</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {thanks.map(({ id, text, createdAt, from, to }) => (
              <li key={id} className="grid gap-1 py-3">
                <p className="flex flex-wrap justify-between gap-x-4 text-sm text-secondary">
                  <span className="wrap-anywhere">
                    {t('care.team.between', { from: nameOf(from), to: nameOf(to) })}
                  </span>
                  <DateText value={createdAt} zone={place.zone} t={t} />
                </p>
                <p className="wrap-anywhere">
                  <bdi>{text}</bdi>
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>
      {kinds.length > 0 && (
        <Section title={t('care.team.history')} text={t('care.team.historyText')}>
          <Table
            caption={t('care.team.history')}
            rows={months}
            rowKey={({ first }) => first}
            columns={[
              {
                key: 'month',
                header: t('care.team.month'),
                cell: ({ first }) =>
                  `${monthName(first, t.locale, place.calendar)} ${localDigits(partsOf(first, place.calendar).year, t.locale)}`,
              },
              ...kinds.map((kind) => ({
                key: kind,
                header: t(`care.team.${kind}`),
                numeric: true,
                cell: (row: (typeof months)[number]) => <NumberText value={row[kind] ?? 0} t={t} />,
              })),
            ]}
          />
        </Section>
      )}
    </div>
  );
}
