import { read } from '@/app/admin/run';
import { Badge } from '@/components/ui/badge';
import { TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { Table } from '@/components/ui/table';
import { SelectField } from '@/components/ui/text-field';
import { Ltr, MoneyText, NumberText } from '@/components/ui/values';
import { LEVELS } from '@/lib/agents/rules';
import { getT } from '@/lib/i18n/server';
import { money } from '@/lib/money';
import { PROVIDERS, readAgents, type AgentsPage } from '@/lib/platform/agents';
import { requirePlatform } from '@/lib/platform/server';
import { PageHead, planName, ProvedDialog } from '../businesses/parts/shared';
import { setCeiling, setStopped } from './actions';

type Props = { searchParams: Promise<{ business?: string | string[] }> };
type Row = AgentsPage['rows'][number];
type Kind = Parameters<typeof setStopped>[0];

/** What the assistants of all businesses did, and the buttons that stop them. */
export default async function AgentsAdminPage({ searchParams }: Props) {
  const staff = await requirePlatform('agent.view');
  const { business } = await searchParams;
  const { found } = await read(staff, (scope) =>
    readAgents(scope, typeof business === 'string' ? business : undefined),
  );
  if (!found) return null;
  const t = await getT();
  const { rules, canStop } = found;
  const here = '/admin/agents';
  const button = (kind: Kind, id: string, name: string, isStopped: boolean, isBig = false) => {
    if (!canStop) return null;
    const word = isStopped ? 'start' : 'stop';
    const title = t(`platformAgents.${word}Title`, { name });
    return (
      <ProvedDialog
        staff={staff}
        here={here}
        variant={isBig && !isStopped ? 'danger' : 'secondary'}
        label={isBig ? title : t(`platformAgents.${word}`)}
        fullLabel={title}
        title={title}
        text={t(`platformAgents.${word}Text`)}
        submit={t(`platformAgents.${word}`)}
        done={t(`platformAgents.${word}Done`)}
        action={setStopped.bind(null, kind, id, !isStopped)}
      />
    );
  };
  const state = (isStopped: boolean) => (
    <Badge tone={isStopped ? 'warning' : 'success'}>
      {t(isStopped ? 'platformAgents.isStopped' : 'platformAgents.isOn')}
    </Badge>
  );
  const line = 'flex flex-wrap items-center justify-between gap-3 py-3 text-sm';
  const list = 'divide-y divide-border border-y border-border';
  const number = (key: 'runs' | 'helped' | 'handed' | 'asked' | 'refused') => ({
    key,
    header: t(`platformAgents.${key}`),
    numeric: true,
    cell: (row: Row) => <NumberText value={row[key]} t={t} />,
  });
  const ceilings = (kind: 'plans' | 'industries', rows: { id: string; name: string }[]) => (
    <ul className={list}>
      {rows.map(({ id, name }) => {
        const level = rules[kind][id] ?? 'auto';
        const title = t('platformAgents.ceilingOf', { name });
        return (
          <li key={id} className={line}>
            <span>
              {name}: {t(`agents.${level}`)}
            </span>
            {canStop && (
              <ProvedDialog
                staff={staff}
                here={here}
                label={t('platformAgents.change')}
                fullLabel={title}
                title={title}
                text={t('platformAgents.ceilingText')}
                submit={t('ui.save')}
                done={t('platformAgents.saved')}
                action={setCeiling.bind(null, kind, id)}
              >
                <SelectField
                  name="level"
                  label={t('platformAgents.ceiling')}
                  defaultValue={level}
                  options={LEVELS.map((value) => ({ value, label: t(`agents.${value}`) }))}
                  required
                />
              </ProvedDialog>
            )}
          </li>
        );
      })}
    </ul>
  );
  return (
    <div className="grid max-w-4xl min-w-0 gap-10">
      <PageHead
        title={t('platformAgents.title')}
        text={t('platformAgents.text')}
        actions={button('agent', 'all', t('platformAgents.all'), found.allStopped, true)}
      />
      {found.allStopped && (
        <p role="status" className="rounded-md bg-warning-soft px-4 py-3 text-warning">
          {t('platformAgents.allStopped')}
        </p>
      )}
      {found.asked && (
        <div className={line + ' border-y border-border'}>
          <TextLink href={`/admin/businesses/${found.asked.id}`}>{found.asked.name}</TextLink>
          {button('business', found.asked.id, found.asked.name, false)}
        </div>
      )}
      <Section
        title={t('platformAgents.numbers', { count: found.days })}
        text={t('platformAgents.numbersText')}
      >
        <Table<Row>
          caption={t('platformAgents.numbers', { count: found.days })}
          rows={found.rows}
          rowKey={({ name }) => name}
          columns={[
            {
              key: 'name',
              header: t('platformAgents.assistant'),
              cell: ({ name, isStopped }) => (
                <span className="inline-flex flex-wrap items-center gap-2">
                  {t(`agents.${name}`)}
                  {isStopped && state(true)}
                </span>
              ),
            },
            number('runs'),
            number('helped'),
            number('handed'),
            number('asked'),
            number('refused'),
            {
              key: 'cost',
              header: t('platformAgents.cost'),
              numeric: true,
              cell: ({ cost }) => <MoneyText value={money(cost, 'IRR')} t={t} />,
            },
            {
              key: 'stop',
              header: t('platformAgents.control'),
              cell: ({ name, isStopped }) =>
                button('agent', name, t(`agents.${name}`), isStopped) ?? state(isStopped),
            },
          ]}
        />
        <p className="text-sm">
          {t('platformAgents.objections', { count: found.objections })}{' '}
          <TextLink href="/admin/settings">{t('platformAgents.versions')}</TextLink>
        </p>
      </Section>
      <Section title={t('platformAgents.providers')} text={t('platformAgents.providersText')}>
        <ul className={list}>
          {PROVIDERS.map((name) => {
            const isStopped = rules.providers.includes(name);
            const label = t(`platformAgents.names.${name}`);
            return (
              <li key={name} className={line}>
                <span className="flex flex-wrap items-center gap-2">
                  <Ltr>{label}</Ltr> {state(isStopped)}
                </span>
                {button('provider', name, label, isStopped)}
              </li>
            );
          })}
        </ul>
      </Section>
      <Section title={t('platformAgents.businesses')} text={t('platformAgents.businessesText')}>
        {found.stopped.length === 0 ? (
          <p className="text-sm text-secondary">{t('platformAgents.noBusiness')}</p>
        ) : (
          <ul className={list}>
            {found.stopped.map(({ id, name }) => (
              <li key={id} className={line}>
                <TextLink href={`/admin/businesses/${id}`}>{name}</TextLink>
                {button('business', id, name, true)}
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title={t('platformAgents.ceilings')} text={t('platformAgents.ceilingsText')}>
        <h3 className="font-medium">{t('platformAgents.byPlan')}</h3>
        {ceilings(
          'plans',
          found.plans.map((plan) => ({ id: plan.id, name: planName(t, plan) })),
        )}
        <details>
          <summary className="flex min-h-control cursor-pointer items-center font-medium">
            {t('platformAgents.byIndustry')}
          </summary>
          {ceilings(
            'industries',
            found.industries.map((id) => ({ id, name: t(`business.industries.${id}`) })),
          )}
        </details>
      </Section>
    </div>
  );
}
