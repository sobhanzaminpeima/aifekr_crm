import { one, type Query } from '@/app/admin/(work)/businesses/pages';
import { Facts, PageHead } from '@/app/admin/(work)/businesses/parts/shared';
import { WorkForm } from '@/app/admin/(work)/businesses/parts/work-dialog';
import { Sum } from '@/app/app/settings/plan/parts';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { CursorNav } from '@/components/ui/cursor-nav';
import { Meter } from '@/components/ui/meter';
import { MoneyField } from '@/components/ui/money-field';
import { Table } from '@/components/ui/table';
import { TextField } from '@/components/ui/text-field';
import { Ltr } from '@/components/ui/values';
import { ownAccount } from '@/lib/billing/bank';
import { getT } from '@/lib/i18n/server';
import type { Translate } from '@/lib/i18n/translate';
import type { CurrencyCode } from '@/lib/money';
import { readAccount } from '@/lib/resellers/account';
import { localDigits } from '@/lib/text/digits';
import { read } from '../../run';
import { pay } from '../actions';
import { Missing, whenOf } from '../parts';

const BILLS: Record<string, BadgeTone> = { paid: 'success', open: 'info', late: 'danger' };
const PAYMENTS: Record<string, BadgeTone> = {
  reported: 'info',
  confirmed: 'success',
  refused: 'danger',
};

type Line = { kind: string; name: string | null; detail: unknown };
function what({ kind, name, detail }: Line, t: Translate) {
  const { fa, en, reason } = detail as { fa?: string; en?: string; reason?: string };
  const title = (t.locale === 'fa' ? fa : en) ?? reason;
  return (
    <span className="grid min-w-0">
      <span>
        {t(`partner.money.kinds.${kind as 'charge'}`)}
        {title && <>: {title}</>}
      </span>
      {name && <span className="text-sm text-secondary wrap-anywhere">{name}</span>}
    </span>
  );
}

export default async function MoneyPage({ searchParams }: { searchParams: Query }) {
  const before = one((await searchParams).before);
  const found = await read(async (s) => ({
    ...(await readAccount(s, { before })),
    region: s.house.region,
  }));
  if (!found) return <Missing />;
  const { account, terms, room, bills, lines, next, payments, region } = found;
  const t = await getT();
  const when = whenOf(region, t);
  const currency = (terms?.currency ?? (region === 'iran' ? 'IRR' : 'USD')) as CurrencyCode;
  const sum = (amount: bigint) => <Sum amount={amount} currency={currency} t={t} />;
  const { balance, percent, paying } = account;
  const owed = balance < 0n ? -balance : 0n;
  const target = ownAccount();
  return (
    <div className="grid min-w-0 gap-10">
      <div className="grid gap-4">
        <PageHead title={t('partner.money.title')} text={t('partner.money.text')} />
        <p className="flex flex-wrap items-baseline gap-x-3 text-md">
          <span>
            {t(
              balance < 0n
                ? 'partner.money.debt'
                : balance > 0n
                  ? 'partner.money.credit'
                  : 'partner.money.even',
            )}
          </span>
          {balance !== 0n && (
            <strong className="text-xl">{sum(balance < 0n ? owed : balance)}</strong>
          )}
        </p>
        {terms && room !== null ? (
          <div className="grid max-w-xl gap-3">
            {terms.creditLimit > 0n && (
              <Meter
                percent={Number((owed * 100n) / terms.creditLimit)}
                tone={
                  room <= 0n
                    ? 'danger'
                    : owed * 10n >= terms.creditLimit * 8n
                      ? 'warning'
                      : 'neutral'
                }
              />
            )}
            <Facts
              rows={[
                [t('partner.money.room'), <span key="r">{sum(room > 0n ? room : 0n)}</span>],
                [t('partner.terms.limit'), <span key="l">{sum(terms.creditLimit)}</span>],
                [
                  t('partner.money.percent'),
                  t('partner.money.percentText', {
                    percent: localDigits(percent ?? 0, t.locale),
                    count: localDigits(paying, t.locale),
                  }),
                ],
              ]}
            />
          </div>
        ) : (
          <p className="text-sm text-secondary">{t('partner.money.noTerms')}</p>
        )}
      </div>

      <Section title={t('partner.money.invoices')}>
        {bills.length === 0 ? (
          <p className="text-sm text-secondary">{t('partner.money.noInvoices')}</p>
        ) : (
          <Table
            caption={t('partner.money.invoices')}
            rows={bills}
            rowKey={({ id }) => id}
            columns={[
              {
                key: 'number',
                header: t('partner.money.number'),
                cell: ({ id, number }) => (
                  <TextLink href={`/partner/money/${id}`}>
                    {t('partner.money.see', { number: localDigits(number, t.locale) })}
                  </TextLink>
                ),
              },
              {
                key: 'month',
                header: t('partner.money.month'),
                cell: ({ month }) => localDigits(month.replace('-', '/'), t.locale),
              },
              {
                key: 'state',
                header: t('partner.money.state'),
                cell: ({ state }) => (
                  <Badge tone={BILLS[state]}>{t(`partner.money.bill.${state}`)}</Badge>
                ),
              },
              {
                key: 'due',
                header: t('partner.money.due'),
                cell: ({ dueAt }) => when(dueAt),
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
      </Section>

      <Section title={t('partner.money.pay')} text={t('partner.money.payText')}>
        <p className="text-sm">
          {target ? (
            <>
              {t('partner.money.account')}: <Ltr>{target}</Ltr>
            </>
          ) : (
            t('partner.money.noAccount')
          )}
        </p>
        {terms && (
          <div className="max-w-md">
            <WorkForm
              action={pay}
              submit={t('partner.money.pay')}
              done={t('partner.money.payDone')}
            >
              <input type="hidden" name="currency" value={currency} />
              <MoneyField
                name="amount"
                label={t('partner.money.payAmount')}
                currency={currency}
                required
              />
              <TextField
                kind="code"
                name="reference"
                label={t('partner.money.reference')}
                maxLength={100}
                autoComplete="off"
                required
              />
            </WorkForm>
          </div>
        )}
        {payments.length > 0 && (
          <Table
            caption={t('partner.money.payments')}
            rows={payments}
            rowKey={({ id }) => id}
            columns={[
              {
                key: 'reference',
                header: t('partner.money.reference'),
                cell: ({ reference, reason }) => (
                  <span className="grid min-w-0">
                    <Ltr>{reference}</Ltr>
                    {reason && <span className="text-sm text-secondary">{reason}</span>}
                  </span>
                ),
              },
              {
                key: 'state',
                header: t('partner.money.state'),
                cell: ({ status }) => (
                  <Badge tone={PAYMENTS[status]}>
                    {t(`partner.money.paymentStates.${status as 'reported'}`)}
                  </Badge>
                ),
              },
              {
                key: 'day',
                header: t('partner.money.day'),
                cell: ({ createdAt }) => when(createdAt),
              },
              {
                key: 'amount',
                header: t('partner.money.amount'),
                numeric: true,
                cell: ({ amount }) => sum(amount),
              },
            ]}
          />
        )}
      </Section>

      <Section title={t('partner.money.lines')}>
        {lines.length === 0 ? (
          <p className="text-sm text-secondary">{t('partner.money.noLines')}</p>
        ) : (
          <Table
            caption={t('partner.money.lines')}
            rows={lines}
            rowKey={({ id }) => id}
            columns={[
              { key: 'what', header: t('partner.money.what'), cell: (line) => what(line, t) },
              {
                key: 'day',
                header: t('partner.money.day'),
                cell: ({ createdAt }) => when(createdAt),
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
                cell: ({ balance: after }) => sum(after),
              },
            ]}
          />
        )}
        {(before || next) && (
          <CursorNav
            t={t}
            previous={before ? '/partner/money' : undefined}
            next={next ? `/partner/money?before=${next}` : undefined}
          />
        )}
      </Section>
    </div>
  );
}
