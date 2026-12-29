import { randomUUID } from 'node:crypto';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { ButtonLink, FrameLink, TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/choice';
import { DateField } from '@/components/ui/date/date-field';
import { Form, SubmitButton } from '@/components/ui/form';
import { MoneyField } from '@/components/ui/money-field';
import { Table } from '@/components/ui/table';
import { SelectField, TextField } from '@/components/ui/text-field';
import { DateText, Ltr, MoneyText } from '@/components/ui/values';
import { allows } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { todayOf } from '@/lib/invoices/common';
import { invoiceById } from '@/lib/invoices/invoices';
import { numberIn } from '@/lib/invoices/settle';
import { taxSystem } from '@/lib/invoices/tax';
import { formatMoney } from '@/lib/money';
import { payWay } from '@/lib/payment';
import { formatNumber } from '@/lib/text/digits';
import { ActButton } from '../../account/parts/act-button';
import { Head } from '../../products/parts';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import {
  createLink,
  moveInvoice,
  saveCredit,
  savePlan,
  sendToTax,
  writeInvoiceMoney,
} from '../actions';
import {
  DayText,
  History,
  InvoiceBadge,
  nameOfInvoice,
  one,
  orNothing,
  PaperLines,
  PaperSums,
  PartyText,
  Revision,
  summary,
  SumLine,
  type Query,
} from '../parts';
import { PayLink } from '../pay-link';

const PAYMENT_TONES = {
  started: 'warning',
  verified: 'success',
  failed: 'danger',
  expired: 'neutral',
} as const satisfies Record<string, BadgeTone>;
const paymentState = z.enum(['started', 'verified', 'failed', 'expired']);
const methodOf = z.enum(['cash', 'card', 'transfer', 'online', 'cheque']);
const chequeStatus = z.enum(['pending', 'deposited', 'cleared', 'bounced', 'returned']);
const taxStatus = z.enum(['queued', 'sent', 'accepted', 'rejected', 'failed']);
const PART_TONES = { paid: 'success', overdue: 'danger', open: 'neutral' } as const;
const DONE = {
  saved: 'invoice.saved',
  issued: 'invoice.issued',
  credited: 'invoice.credit.made',
} as const;

export default async function InvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Query;
}) {
  if (!isForPilot()) notFound();
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const done = one((await searchParams).done);
  const { why, found } = await look(async (scope, { access, modules }) => ({
    business: scope.businessId,
    row: await orNothing(() => invoiceById(scope, id)),
    calendar: (await todayOf(scope)).calendar,
    canPay: (await payWay(scope)) !== null,
    settings: allows(access, 'business.edit'),
    orders: allows(access, 'order.view') && modules.has('shop'),
    quotes: allows(access, 'quote.view'),
    customers: allows(access, 'customer.view'),
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, row, calendar } = found;
  const { currency, may, zone } = row;
  const money = (amount: bigint) => <MoneyText value={{ amount, currency }} t={t} />;
  const day = (value: NonNullable<typeof row.dueOn>) => (
    <DayText day={value} t={t} calendar={calendar} />
  );
  const isInvoice = row.kind === 'invoice';
  const isDraft = row.status === 'draft';
  const isOpen = isInvoice && !isDraft;
  const kept = row.paid - row.refunded;
  const revision = <Revision of={row} />;
  const nonce = <input type="hidden" name="nonce" value={randomUUID()} />;
  const left = row.lines.filter(({ quantity, credited }) => quantity > credited);
  const canCredit = isOpen && may.edit && row.credited < row.total;
  const act = (to: Parameters<typeof moveInvoice>[1]) => moveInvoice.bind(null, business, to);
  const method = (
    <SelectField
      name="method"
      label={t('invoice.method')}
      required
      options={(['transfer', 'card', 'cash'] as const).map((value) => ({
        value,
        label: t(`invoice.methods.${value}`),
      }))}
    />
  );
  const tax = taxSystem();
  const title = nameOfInvoice(row, t);
  return (
    <div className="grid min-w-0 max-w-3xl gap-8">
      <Head
        title={title}
        back={{ href: '/app/invoices', label: t('invoice.title') }}
        done={Object.hasOwn(DONE, done) ? t(DONE[done as keyof typeof DONE]) : null}
      >
        {isDraft && may.edit && isInvoice && (
          <ButtonLink href={`/app/invoices/${id}/edit`}>{t('invoice.edit')}</ButtonLink>
        )}
        <FrameLink href={`/app/invoices/${id}/pdf`} download>
          {t('invoice.pdf')}
        </FrameLink>
      </Head>
      <div className="-mt-5 grid gap-1">
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <InvoiceBadge state={row.state} t={t} />
          {row.issuedOn && (
            <span>
              {t('invoice.day')}: {day(row.issuedOn)}
            </span>
          )}
          {row.nextDue && row.open > 0n && (
            <span>
              {t('invoice.dueOn')}: {day(row.nextDue)}
            </span>
          )}
        </p>
        <p className="flex flex-wrap items-center gap-x-4">
          {row.contactId && found.customers ? (
            <TextLink
              href={'/app/customers/' + row.contactId}
              className="inline-flex min-h-control items-center wrap-anywhere"
            >
              {row.buyer.name}
            </TextLink>
          ) : (
            <span className="wrap-anywhere">{row.buyer.name}</span>
          )}
          {row.order && found.orders && (
            <TextLink
              href={'/app/orders/' + row.order.id}
              className="inline-flex min-h-control items-center"
            >
              {t('invoice.ofOrder', { number: row.order.number })}
            </TextLink>
          )}
          {row.quote && found.quotes && (
            <TextLink
              href={'/app/quotes/' + row.quote.id}
              className="inline-flex min-h-control items-center"
            >
              {t('invoice.ofQuote', { number: row.quote.number })}
            </TextLink>
          )}
          {row.source && (
            <TextLink
              href={'/app/invoices/' + row.source.id}
              className="inline-flex min-h-control items-center"
            >
              {t('invoice.creditOne', { number: numberIn(row.source, t.locale) })}
            </TextLink>
          )}
        </p>
        {row.reason && (
          <p className="wrap-anywhere">
            {t('invoice.credit.reason')}: {row.reason}
          </p>
        )}
      </div>

      {row.owed > 0n && (
        <p role="alert" className="rounded-md bg-danger-soft px-4 py-3 text-danger">
          {t('invoice.oweBack', { amount: formatMoney({ amount: row.owed, currency }, t) })}
        </p>
      )}
      {isOpen && row.order?.status === 'cancelled' && row.credited < row.total && (
        <p className="rounded-md bg-warning-soft px-4 py-3">{t('invoice.orderCancelled')}</p>
      )}

      {isOpen && row.order?.status !== 'cancelled' && row.isUncredited && (
        <p className="rounded-md bg-warning-soft px-4 py-3">{t('invoice.orderReturned')}</p>
      )}

      {isDraft && isInvoice && may.edit && (
        <section className="grid gap-4 border-y border-border py-5">
          <Form action={act('issue')} className="gap-2">
            {revision}
            <div>
              <SubmitButton>{t('invoice.issue')}</SubmitButton>
            </div>
            <p className="text-sm text-secondary">{t('invoice.issueHint')}</p>
          </Form>
          <Form action={act('drop')} className="gap-2">
            {revision}
            <div>
              <SubmitButton variant="quiet">{t('invoice.drop')}</SubmitButton>
            </div>
          </Form>
        </section>
      )}

      {isOpen && row.open > 0n && (may.link || may.pay) && (
        <Section title={t('invoice.collect')}>
          {may.link && (
            <details open className="border-t border-border py-2">
              <summary className={summary}>{t('invoice.link.title')}</summary>
              <div className="py-3">
                {found.canPay ? (
                  <PayLink
                    {...{ id, currency }}
                    version={row.version}
                    whole={row.order !== null}
                    create={createLink.bind(null, business)}
                  />
                ) : (
                  <div className="grid gap-3">
                    <p className="text-secondary">{t('invoice.link.off')}</p>
                    {found.settings && (
                      <div>
                        <ButtonLink href="/app/settings/money">
                          {t('invoice.setting.title')}
                        </ButtonLink>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </details>
          )}
          {may.pay && (
            <details key={row.version} className="border-t border-border py-2">
              <summary className={summary}>{t('invoice.record')}</summary>
              <Form
                action={writeInvoiceMoney.bind(null, business, 'payment')}
                className="max-w-md py-3"
              >
                {revision}
                {nonce}
                <MoneyField
                  name="amount"
                  label={t('invoice.amount')}
                  currency={currency}
                  defaultValue={{ amount: row.open, currency }}
                  required
                />
                {method}
                <TextField
                  name="receipt"
                  kind="code"
                  label={t('invoice.receipt')}
                  maxLength={80}
                  autoComplete="off"
                />
                <div>
                  <SubmitButton>{t('invoice.record')}</SubmitButton>
                </div>
              </Form>
            </details>
          )}
          {may.pay && (
            <div>
              <ButtonLink href={'/app/cheques?invoice=' + id}>
                {t('invoice.cheque.make')}
              </ButtonLink>
            </div>
          )}
        </Section>
      )}

      <Section title={t('invoice.lines')}>
        <PaperLines lines={row.lines} currency={currency} t={t} />
        <PaperSums sums={row} lines={row.lines} currency={currency} t={t}>
          {row.credited > 0n && (
            <SumLine label={t('invoice.credited')}>{money(-row.credited)}</SumLine>
          )}
          {row.paid > 0n && <SumLine label={t('invoice.paid')}>{money(row.paid)}</SumLine>}
          {row.refunded > 0n && (
            <SumLine label={t('invoice.refunded')}>{money(row.refunded)}</SumLine>
          )}
          {isOpen && (
            <SumLine label={t('invoice.balance')} strong>
              {money(row.open - row.owed)}
            </SumLine>
          )}
        </PaperSums>
        {row.note && <p className="whitespace-pre-line wrap-anywhere">{row.note}</p>}
      </Section>

      <div className="grid items-start gap-8 sm:grid-cols-2">
        <Section title={t('invoice.seller')}>
          <PartyText party={row.seller} t={t} />
        </Section>
        <Section title={t('invoice.buyer')}>
          <PartyText party={row.buyer} t={t} />
        </Section>
      </div>

      {row.payments.length + row.refunds.length > 0 && (
        <Section title={t('invoice.payments')}>
          <ul className="divide-y divide-border border-y border-border">
            {row.payments.map((payment) => {
              const state = paymentState.parse(payment.status);
              return (
                <li key={payment.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
                  <span className="min-w-32">{money(payment.amount)}</span>
                  <span>{t(`invoice.methods.${methodOf.parse(payment.method)}`)}</span>
                  <Badge tone={PAYMENT_TONES[state]}>{t(`invoice.paymentStatus.${state}`)}</Badge>
                  {payment.receipt && (
                    <span className="text-sm">
                      <Ltr>{payment.receipt}</Ltr>
                    </span>
                  )}
                  <span className="text-sm text-secondary">
                    <DateText
                      value={payment.verifiedAt ?? payment.createdAt}
                      {...{ zone, t, calendar }}
                      withTime
                    />
                  </span>
                </li>
              );
            })}
            {row.refunds.map((refund) => (
              <li key={refund.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
                <span className="min-w-32">{money(-refund.amount)}</span>
                <span>{t(`invoice.methods.${methodOf.parse(refund.method)}`)}</span>
                <Badge>{t('invoice.refunded')}</Badge>
                <span className="text-sm wrap-anywhere">{refund.note}</span>
                <span className="text-sm text-secondary">
                  <DateText value={refund.createdAt} {...{ zone, t, calendar }} withTime />
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {row.cheques.length > 0 && (
        <Section title={t('invoice.cheque.list')}>
          <ul className="divide-y divide-border border-y border-border">
            {row.cheques.map((cheque) => (
              <li key={cheque.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
                <TextLink
                  href={'/app/cheques?q=' + encodeURIComponent(cheque.number)}
                  className="inline-flex min-h-control items-center"
                >
                  <Ltr>{cheque.number}</Ltr>
                </TextLink>
                <span>{money(cheque.amount)}</span>
                <span className="wrap-anywhere">{cheque.bank}</span>
                {day(cheque.dueOn)}
                <Badge>{t(`invoice.cheque.statuses.${chequeStatus.parse(cheque.status)}`)}</Badge>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {row.instalments.length > 0 && (
        <Section title={t('invoice.plan.title')}>
          <Table
            caption={t('invoice.plan.title')}
            rows={row.instalments.map((part, index) => ({ ...part, count: index + 1 }))}
            rowKey={(part) => part.id}
            columns={[
              {
                key: 'part',
                header: t('invoice.plan.part'),
                cell: ({ count }) => formatNumber(count, t.locale),
              },
              { key: 'due', header: t('invoice.dueOn'), cell: ({ dueOn }) => day(dueOn) },
              {
                key: 'state',
                header: t('invoice.state'),
                cell: ({ state }) => (
                  <Badge tone={PART_TONES[state]}>{t(`invoice.plan.states.${state}`)}</Badge>
                ),
              },
              {
                key: 'amount',
                header: t('invoice.amount'),
                numeric: true,
                cell: ({ amount }) => money(amount),
              },
              {
                key: 'rest',
                header: t('invoice.plan.rest'),
                numeric: true,
                cell: (part) => money(part.left),
              },
            ]}
          />
        </Section>
      )}

      {row.credits.length > 0 && (
        <Section title={t('invoice.credit.list')}>
          <ul className="divide-y divide-border border-y border-border">
            {row.credits.map((credit) => (
              <li key={credit.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
                <TextLink
                  href={'/app/invoices/' + credit.id}
                  className="inline-flex min-h-control items-center"
                >
                  {nameOfInvoice({ ...credit, kind: 'credit' }, t)}
                </TextLink>
                <span>{money(credit.total)}</span>
                <span className="text-sm wrap-anywhere">{credit.reason}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {tax && !isDraft && may.edit && (
        <Section title={t('invoice.taxes.title')} text={t('invoice.taxes.text')}>
          {row.tax && (
            <p className="flex flex-wrap items-center gap-x-4">
              <Badge>{t(`invoice.taxes.status.${taxStatus.parse(row.tax.status)}`)}</Badge>
              {row.tax.reference && <Ltr>{row.tax.reference}</Ltr>}
              {z
                .array(z.string())
                .catch([])
                .parse(row.tax.problems)
                .map((reason) => (
                  <span key={reason} className="wrap-anywhere">
                    {reason}
                  </span>
                ))}
            </p>
          )}
          {(!row.tax || ['rejected', 'failed'].includes(row.tax.status)) && (
            <ActButton
              action={sendToTax.bind(null, business, id)}
              label={t('invoice.taxes.send')}
            />
          )}
        </Section>
      )}

      <div className="grid">
        {isOpen && may.edit && row.open > 0n && (
          <details className="border-t border-border py-2">
            <summary className={summary}>
              {t(row.instalments.length ? 'invoice.plan.again' : 'invoice.plan.title')}
            </summary>
            <Form action={savePlan.bind(null, business)} className="max-w-md py-3">
              {revision}
              <p className="text-sm text-secondary">{t('invoice.plan.text')}</p>
              <TextField
                name="count"
                kind="number"
                label={t('invoice.plan.count')}
                hint={t('invoice.plan.countHint')}
                required
                autoComplete="off"
              />
              <DateField
                name="first"
                label={t('invoice.plan.first')}
                zone={zone}
                calendar={calendar}
                min={row.today}
                required
              />
              <div>
                <SubmitButton>{t('invoice.plan.make')}</SubmitButton>
              </div>
            </Form>
            {row.instalments.length > 0 && (
              <Form action={act('dropPlan')} className="gap-1 pb-3">
                {revision}
                <div>
                  <SubmitButton variant="quiet">{t('invoice.plan.drop')}</SubmitButton>
                </div>
              </Form>
            )}
          </details>
        )}
        {canCredit && (
          <details className="border-t border-border py-2">
            <summary className={summary}>{t('invoice.credit.title')}</summary>
            <Form action={saveCredit.bind(null, business)} className="max-w-md py-3">
              {revision}
              {nonce}
              <p className="text-sm text-secondary">{t('invoice.credit.text')}</p>
              {left.map((line) => (
                <TextField
                  key={line.id}
                  name={'back-' + line.id}
                  kind="number"
                  label={t('invoice.credit.count', { title: line.title })}
                  hint={t('invoice.credit.rest', {
                    count: formatNumber(line.quantity - line.credited, t.locale),
                  })}
                  autoComplete="off"
                />
              ))}
              {row.shipping > 0n && (
                <Checkbox name="shipping" value="yes" label={t('invoice.credit.shipping')} />
              )}
              <TextField
                name="reason"
                label={t('invoice.credit.reason')}
                required
                maxLength={300}
                autoComplete="off"
              />
              <div>
                <SubmitButton>{t('invoice.credit.make')}</SubmitButton>
              </div>
            </Form>
          </details>
        )}
        {isOpen && may.refund && kept > 0n && (
          <details open={row.owed > 0n} className="border-t border-border py-2">
            <summary className={summary}>{t('invoice.refund')}</summary>
            <Form
              action={writeInvoiceMoney.bind(null, business, 'refund')}
              className="max-w-md py-3"
            >
              {revision}
              {nonce}
              <p className="text-sm text-secondary">{t('invoice.refundText')}</p>
              <MoneyField
                name="amount"
                label={t('invoice.amount')}
                currency={currency}
                defaultValue={row.owed > 0n ? { amount: row.owed, currency } : undefined}
                required
              />
              {method}
              <TextField
                name="note"
                label={t('invoice.refundWhy')}
                required
                maxLength={300}
                autoComplete="off"
              />
              <div>
                <SubmitButton>{t('invoice.refund')}</SubmitButton>
              </div>
            </Form>
          </details>
        )}
        <details className="border-y border-border py-2">
          <summary className={summary}>{t('invoice.history')}</summary>
          <div className="py-3">
            <History events={row.events} {...{ zone, t, calendar, currency }} />
          </div>
        </details>
      </div>
    </div>
  );
}
