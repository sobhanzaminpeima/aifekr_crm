import { notFound } from 'next/navigation';
import { AskFirst } from '@/app/app/account/parts/ask-first';
import { Badge } from '@/components/ui/badge';
import { TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { Form, SubmitButton } from '@/components/ui/form';
import { Meter } from '@/components/ui/meter';
import { MoneyField } from '@/components/ui/money-field';
import { SelectField } from '@/components/ui/text-field';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { formatMoney, isCurrency, money } from '@/lib/money';
import { targetsOf } from '@/lib/reports/targets';
import { formatNumber, localDigits } from '@/lib/text/digits';
import { addDays, isDay, monthName, partsOf } from '@/lib/time';
import { Head } from '../../products/parts';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { dropTarget, target } from '../actions';
import { choicesFor } from '../builder';
import { REPORTS } from '../work';

export default async function Targets({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  if (!isForPilot()) notFound();
  const { month: asked } = await searchParams;
  const { why, found } = await look(async (s) => ({
    business: s.businessId,
    targets: await targetsOf(s, asked && isDay(asked) ? asked : undefined),
    choices: await choicesFor(s),
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, targets, choices } = found;
  const { month, rows, canSet } = targets;
  const { calendar, region } = choices.place;
  const { year } = partsOf(month.from, calendar);
  const link = (day: string, label: string) => (
    <TextLink
      href={`${REPORTS}/targets?month=${day}`}
      className="inline-flex min-h-control items-center"
    >
      {label}
    </TextLink>
  );
  return (
    <div className="grid max-w-2xl min-w-0 gap-8">
      <div className="grid gap-2">
        <Head
          back={{ href: REPORTS, label: t('reports.back') }}
          title={t('reports.targets.title')}
        />
        <p className="text-secondary">{t('reports.targets.text')}</p>
      </div>
      <Section
        title={`${monthName(month.from, t.locale, calendar)} ${localDigits(year, t.locale)}`}
        actions={
          <span className="flex gap-4">
            {link(addDays(month.from, -1), t('reports.targets.before'))}
            {link(addDays(month.to, 1), t('reports.targets.after'))}
          </span>
        }
      >
        {rows.length === 0 ? (
          <p className="text-secondary">{t('reports.targets.none')}</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {rows.map((row) => {
              const name =
                row.member?.user.name ?? row.branch?.name ?? t('reports.targets.everybody');
              const currency = isCurrency(row.currency) ? row.currency : 'IRR';
              const percent = Number((row.sold * 100n) / row.amount);
              const say = (amount: bigint) => formatMoney(money(amount, currency), t);
              return (
                <li key={row.id} className="grid gap-2 py-4">
                  <p className="flex flex-wrap items-center gap-x-3">
                    <span className="font-medium wrap-anywhere">{name}</span>
                    <span>
                      {t('reports.targets.percent', { percent: formatNumber(percent, t.locale) })}
                    </span>
                    {percent >= 100 && <Badge tone="success">{t('reports.targets.done')}</Badge>}
                  </p>
                  <Meter percent={percent} />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-sm text-secondary">
                      {t('reports.targets.reached', {
                        sold: say(row.sold),
                        amount: say(row.amount),
                      })}
                    </p>
                    {canSet && (
                      <AskFirst
                        label={t('reports.targets.drop')}
                        fullLabel={t('reports.targets.dropOf', { name })}
                        title={t('reports.targets.dropOf', { name })}
                        text={t('reports.save.dropText')}
                        done={t('invoice.saved')}
                        action={dropTarget.bind(null, business, row.id)}
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
      {canSet && (
        <Section title={t('reports.targets.add')}>
          <Form
            key={rows.map(({ id, version }) => `${id}:${version}`).join()}
            action={target.bind(null, business, month.from)}
            className="max-w-md"
          >
            <SelectField
              name="whose"
              label={t('reports.targets.whose')}
              hint={t('reports.targets.hint')}
              options={[
                { value: 'all', label: t('reports.targets.everybody') },
                ...(choices.branches.length > 1
                  ? choices.branches.map(({ id, name }) => ({ value: `branch:${id}`, label: name }))
                  : []),
                ...choices.members.map(({ id, name }) => ({ value: `member:${id}`, label: name })),
              ]}
              required
            />
            <MoneyField
              name="amount"
              label={t('reports.targets.amount')}
              currency={region === 'iran' ? 'IRR' : 'USD'}
              required
            />
            <div>
              <SubmitButton>{t('reports.targets.save')}</SubmitButton>
            </div>
          </Form>
        </Section>
      )}
    </div>
  );
}
