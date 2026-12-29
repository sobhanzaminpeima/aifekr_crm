import { randomUUID } from 'node:crypto';
import type { ReactNode } from 'react';
import { read } from '@/app/admin/run';
import { currencyOf, Sum } from '@/app/app/settings/plan/parts';
import { TermsFacts } from '@/components/reseller/terms';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { RadioGroup } from '@/components/ui/choice';
import { CursorNav } from '@/components/ui/cursor-nav';
import { MoneyField } from '@/components/ui/money-field';
import { Table } from '@/components/ui/table';
import { Ltr } from '@/components/ui/values';
import { getT } from '@/lib/i18n/server';
import type { Translate } from '@/lib/i18n/translate';
import { formatPhone } from '@/lib/phone';
import { readReseller, termsCurrency, type ResellerPage as Found } from '@/lib/platform/resellers';
import { requirePlatform } from '@/lib/platform/server';
import type { StaffSession } from '@/lib/platform/session';
import { formatNumber, localDigits } from '@/lib/text/digits';
import { one, type Query } from '../../businesses/pages';
import {
  Facts,
  Missing,
  PageHead,
  planName,
  ProvedDialog,
  ReasonField,
  StatusBadge,
  When,
} from '../../businesses/parts/shared';
import { correct, decidePayment, offer, setStatus } from '../actions';
import { MOVES, STAGES, STATES } from '../tones';
import { TermsFields } from './terms-form';

type Part = { t: Translate; staff: StaffSession; here: string; found: Found };
type Step = 'accept' | 'refuse' | 'stop' | 'resume' | 'end';
const STEPS: Record<string, readonly (readonly [Step, string])[]> = {
  applied: [
    ['accept', 'active'],
    ['refuse', 'refused'],
  ],
  active: [
    ['stop', 'stopped'],
    ['end', 'ended'],
  ],
  stopped: [
    ['resume', 'active'],
    ['end', 'ended'],
  ],
};
const DANGER = new Set<Step>(['refuse', 'stop', 'end']);

const Steps = ({ t, staff, here, found }: Part) =>
  (STEPS[found.reseller.status] ?? []).map(([step, to]) => (
    <ProvedDialog
      key={step}
      staff={staff}
      here={here}
      variant={step === 'accept' ? 'primary' : step === 'end' ? 'quiet' : 'secondary'}
      label={t(`platformResellers.${step}`)}
      title={t(`platformResellers.${step}Title`, { name: found.reseller.name })}
      text={t(`platformResellers.${step}Text`)}
      submit={t(`platformResellers.${step}`)}
      done={t('platformResellers.statusDone')}
      isDanger={DANGER.has(step)}
      action={setStatus.bind(null, found.reseller.id, to)}
    >
      <ReasonField t={t} hint={t('platformResellers.payments.noText')} />
    </ProvedDialog>
  ));

function Terms({ t, staff, here, found }: Part) {
  const [last] = found.terms;
  const agreed = found.terms
    .filter(({ agreedAt }) => agreedAt)
    .toSorted((a, b) => b.agreedAt!.getTime() - a.agreedAt!.getTime())[0];
  const day = (at: Date): ReactNode => <When at={at} t={t} day />;
  const isOpen = ['applied', 'active', 'stopped'].includes(found.reseller.status);
  return (
    <Section title={t('platformResellers.terms.title')} text={t('platformResellers.terms.text')}>
      {!last && <p className="text-sm">{t('platformResellers.terms.none')}</p>}
      {last && !last.agreedAt && (
        <div className="grid gap-3">
          <Badge tone="info">{t('platformResellers.terms.waits')}</Badge>
          <TermsFacts terms={last} day={day} t={t} />
        </div>
      )}
      {agreed && (
        <div className="grid gap-3">
          <p className="text-sm text-secondary">
            {t('platformResellers.terms.agreedAt')} {day(agreed.agreedAt!)}
          </p>
          <TermsFacts terms={agreed} day={day} t={t} />
        </div>
      )}
      <p className="text-sm text-secondary">{t('platformResellers.terms.lawyer')}</p>
      {found.may.edit && isOpen && (
        <div>
          <ProvedDialog
            staff={staff}
            here={here}
            label={t('platformResellers.terms.offer')}
            title={t('platformResellers.terms.offer')}
            text={t('platformResellers.terms.text')}
            submit={t('platformResellers.terms.submit')}
            done={t('platformResellers.terms.done')}
            action={offer.bind(null, found.reseller.id)}
          >
            <TermsFields t={t} found={found} currency={termsCurrency(found.reseller.region)} />
          </ProvedDialog>
        </div>
      )}
    </Section>
  );
}

function Payments({ t, staff, here, found }: Part) {
  if (found.payments.length === 0) return null;
  const text = (key: 'yes' | 'no') => t(`platformResellers.payments.${key}`);
  return (
    <Section title={t('platformResellers.payments.title')}>
      <ul className="divide-y divide-border border-y border-border">
        {found.payments.map(({ id, amount, currency, reference, status, reason, createdAt }) => (
          <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <span className="grid min-w-0 gap-1">
              <span className="text-md font-medium">
                <Sum amount={amount} currency={currency} t={t} />
              </span>
              <span className="flex flex-wrap gap-x-4 text-secondary">
                <Ltr>{reference}</Ltr>
                <When at={createdAt} t={t} />
              </span>
              {reason && <span className="wrap-anywhere">{reason}</span>}
            </span>
            {status === 'reported' && found.may.confirm ? (
              <span className="flex flex-wrap gap-3">
                <ProvedDialog
                  staff={staff}
                  here={here}
                  label={text('yes')}
                  fullLabel={`${text('yes')}: ${reference}`}
                  title={t('platformResellers.payments.yesTitle', { reference })}
                  text={t('platformResellers.payments.yesText')}
                  submit={text('yes')}
                  done={t('platformResellers.payments.yesDone')}
                  action={decidePayment.bind(null, found.reseller.id, id, true)}
                />
                <ProvedDialog
                  staff={staff}
                  here={here}
                  variant="quiet"
                  label={text('no')}
                  fullLabel={`${text('no')}: ${reference}`}
                  title={t('platformResellers.payments.noTitle', { reference })}
                  text={t('platformResellers.payments.noText')}
                  submit={text('no')}
                  done={t('platformResellers.payments.noDone')}
                  action={decidePayment.bind(null, found.reseller.id, id, false)}
                >
                  <ReasonField t={t} hint={t('platformResellers.payments.noText')} />
                </ProvedDialog>
              </span>
            ) : (
              <Badge
                tone={
                  status === 'confirmed' ? 'success' : status === 'reported' ? 'info' : 'neutral'
                }
              >
                {t(`partner.money.paymentStates.${status as 'reported'}`)}
              </Badge>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Account({ t, staff, here, found }: Part) {
  const currency = found.terms.find(({ agreedAt }) => agreedAt)?.currency;
  const sum = (amount: bigint) =>
    currency ? <Sum amount={amount} currency={currency} t={t} /> : '—';
  const digits = (value: number) => localDigits(value, t.locale);
  return (
    <Section
      title={t('platformResellers.account.title')}
      text={t('platformResellers.account.text')}
    >
      <p className="text-md">
        {t('platformResellers.balance')}: <strong>{sum(found.numbers.balance)}</strong>
      </p>
      {found.bills.length > 0 && (
        <Table
          caption={t('partner.money.invoices')}
          rows={found.bills}
          rowKey={({ id }) => id}
          columns={[
            {
              key: 'number',
              header: t('partner.money.number'),
              cell: ({ number, month }) =>
                `${digits(number)}، ${localDigits(month.replace('-', '/'), t.locale)}`,
            },
            {
              key: 'state',
              header: t('partner.money.state'),
              cell: ({ state }) => (
                <Badge tone={state === 'paid' ? 'success' : state === 'late' ? 'danger' : 'info'}>
                  {t(`partner.money.bill.${state}`)}
                </Badge>
              ),
            },
            {
              key: 'due',
              header: t('partner.money.due'),
              cell: ({ dueAt }) => <When at={dueAt} t={t} day />,
            },
            {
              key: 'total',
              header: t('partner.money.total'),
              numeric: true,
              cell: ({ total }) => sum(total),
            },
          ]}
        />
      )}
      {found.lines.length > 0 && (
        <Table
          caption={t('partner.money.lines')}
          rows={found.lines}
          rowKey={({ id }) => id}
          columns={[
            {
              key: 'what',
              header: t('partner.money.what'),
              cell: ({ kind, name, detail }) => (
                <span className="grid min-w-0">
                  {t(`partner.money.kinds.${kind as 'charge'}`)}
                  <span className="text-sm text-secondary wrap-anywhere">
                    {name ?? (detail as { reason?: string }).reason}
                  </span>
                </span>
              ),
            },
            {
              key: 'day',
              header: t('partner.money.day'),
              cell: ({ createdAt }) => <When at={createdAt} t={t} day />,
            },
            {
              key: 'amount',
              header: t('partner.money.amount'),
              numeric: true,
              cell: ({ amount }) => sum(amount),
            },
            {
              key: 'balance',
              header: t('partner.money.balance'),
              numeric: true,
              cell: ({ balance }) => sum(balance),
            },
          ]}
        />
      )}
      {found.next && <CursorNav t={t} next={`${here}?before=${found.next}`} />}
      {found.may.correct && currency && (
        <div>
          <ProvedDialog
            staff={staff}
            here={here}
            label={t('platformResellers.account.correct')}
            title={t('platformResellers.account.correct')}
            text={t('platformResellers.account.correctText')}
            submit={t('platformResellers.account.correct')}
            done={t('platformResellers.account.correctDone')}
            action={correct.bind(null, found.reseller.id, randomUUID())}
          >
            <input type="hidden" name="currency" value={currency} />
            <RadioGroup
              name="direction"
              label={t('platformResellers.account.direction')}
              options={(['less', 'more'] as const).map((value) => ({
                value,
                label: t(`platformResellers.account.${value}`),
              }))}
              defaultValue="less"
              required
            />
            <MoneyField
              name="amount"
              label={t('platformResellers.account.amount')}
              currency={currencyOf(currency)}
              required
            />
            <ReasonField t={t} hint={t('platformResellers.payments.noText')} />
          </ProvedDialog>
        </div>
      )}
    </Section>
  );
}

type Props = { params: Promise<{ id: string }>; searchParams: Query };
export default async function ResellerDetailPage({ params, searchParams }: Props) {
  const staff = await requirePlatform('reseller.view');
  const { id } = await params;
  const before = one((await searchParams).before);
  const { found } = await read(staff, (scope) => readReseller(scope, id, { before }));
  if (!found) return <Missing />;
  const t = await getT();
  const { reseller, members, brand, businesses, moves, may } = found;
  const here = `/admin/resellers/${reseller.id}`;
  const part = { t, staff, here, found };
  const us = t('platformResellers.moves.us');
  const side = (one: string | null) => (one === reseller.id ? reseller.name : one ? '…' : us);
  return (
    <div className="grid max-w-3xl min-w-0 gap-10">
      <div className="grid gap-4">
        <BackLink href="/admin/resellers">{t('platformResellers.title')}</BackLink>
        <PageHead
          title={reseller.name}
          actions={
            <>
              {reseller.status !== 'applied' && reseller.status !== 'refused' && (
                <ButtonLink href={`/admin/messages/new?box=resellers&to=${reseller.id}`}>
                  {t('platformResellers.write')}
                </ButtonLink>
              )}
              {may.edit && <Steps {...part} />}
            </>
          }
        />
        <Facts
          rows={[
            [
              t('platformResellers.state'),
              <Badge key="s" tone={STATES[reseller.status]}>
                {t(`platformResellers.states.${reseller.status as 'active'}`)}
              </Badge>,
            ],
            [
              t('platformResellers.stage'),
              <Badge key="p" tone={STAGES[reseller.stage]}>
                {t(`platformResellers.stages.${reseller.stage as 'good'}`)}
              </Badge>,
            ],
            [
              t('platformResellers.level'),
              t(`platformResellers.levels.${reseller.level as 'start'}`),
            ],
            [t('platformResellers.region'), t(`business.regions.${reseller.region}`)],
            [
              t('platformResellers.contact'),
              <span key="c">
                {reseller.contactName}{' '}
                {reseller.contactPhone && <Ltr>{formatPhone(reseller.contactPhone, t.locale)}</Ltr>}
              </span>,
            ],
            [t('platformResellers.since'), <When key="d" at={reseller.createdAt} t={t} day />],
            ...(reseller.note ? [[t('platformResellers.note'), reseller.note] as const] : []),
            ...(reseller.reason ? [[t('platformResellers.reason'), reseller.reason] as const] : []),
          ]}
        />
      </div>
      <Payments {...part} />
      <Terms {...part} />
      <Account {...part} />
      <Section title={t('platformResellers.businesses')}>
        <p className="text-sm text-secondary">
          {formatNumber(found.numbers.businesses, t.locale)}، {t('platformResellers.paying')}{' '}
          {formatNumber(found.numbers.paying, t.locale)}
        </p>
        {businesses.length > 0 && (
          <Table
            caption={t('platformResellers.businesses')}
            rows={businesses}
            rowKey={(row) => row.id}
            columns={[
              {
                key: 'name',
                header: t('platformResellers.moves.business'),
                cell: (row) => (
                  <TextLink href={`/admin/businesses/${row.id}`} className="wrap-anywhere">
                    {row.name}
                  </TextLink>
                ),
              },
              {
                key: 'status',
                header: t('platformResellers.state'),
                cell: ({ status }) => <StatusBadge status={status} t={t} />,
              },
              {
                key: 'plan',
                header: t('partner.home.plan'),
                cell: ({ subscription }) =>
                  subscription ? planName(t, subscription.plan) : t('partner.home.noPlan'),
              },
              {
                key: 'ends',
                header: t('partner.home.ends'),
                cell: ({ subscription }) =>
                  subscription?.endsAt ? <When at={subscription.endsAt} t={t} day /> : '—',
              },
            ]}
          />
        )}
      </Section>
      {moves.length > 0 && (
        <Section title={t('platformResellers.moves.title')}>
          <Table
            caption={t('platformResellers.moves.title')}
            rows={moves}
            rowKey={(row) => row.id}
            columns={[
              {
                key: 'business',
                header: t('platformResellers.moves.business'),
                cell: ({ business }) => business.name,
              },
              {
                key: 'from',
                header: t('platformResellers.moves.from'),
                cell: ({ fromId }) => side(fromId),
              },
              {
                key: 'to',
                header: t('platformResellers.moves.to'),
                cell: ({ toId }) => side(toId),
              },
              {
                key: 'state',
                header: t('platformResellers.state'),
                cell: ({ state }) => (
                  <Badge tone={MOVES[state]}>
                    {t(`platformResellers.moves.states.${state as 'done'}`)}
                  </Badge>
                ),
              },
              {
                key: 'day',
                header: t('partner.money.day'),
                cell: (row) => <When at={row.decidedAt ?? row.createdAt} t={t} day />,
              },
            ]}
          />
        </Section>
      )}
      <Section title={t('platformResellers.people')}>
        <ul className="divide-y divide-border border-y border-border">
          {members.map((row) => (
            <li key={row.id} className="flex flex-wrap justify-between gap-3 py-2 text-sm">
              <span className="wrap-anywhere">{row.name}</span>
              <span className="text-secondary">
                {t(`partner.roles.${row.role as 'owner'}`)}
                {row.status !== 'active' && ` (${t('partner.people.inactive')})`}
              </span>
            </li>
          ))}
        </ul>
      </Section>
      <Section title={t('platformResellers.brand')}>
        {brand ? (
          <Facts
            rows={[
              [t('partner.brand.name'), brand.name],
              ...(brand.domain
                ? [
                    [
                      t('platformResellers.domain'),
                      <span key="d" className="flex flex-wrap gap-3">
                        <Ltr>{brand.domain}</Ltr>
                        <Badge tone={brand.domainProvedAt ? 'success' : 'warning'}>
                          {t(
                            brand.domainProvedAt
                              ? 'platformResellers.domainProved'
                              : 'platformResellers.domainWaits',
                          )}
                        </Badge>
                      </span>,
                    ] as const,
                  ]
                : []),
            ]}
          />
        ) : (
          <p className="text-sm text-secondary">{t('platformResellers.noBrand')}</p>
        )}
      </Section>
    </div>
  );
}
