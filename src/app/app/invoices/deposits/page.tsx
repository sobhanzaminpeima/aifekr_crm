import { randomUUID } from 'node:crypto';
import { notFound } from 'next/navigation';
import { TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { DateField } from '@/components/ui/date/date-field';
import { Form, SubmitButton } from '@/components/ui/form';
import { MoneyField } from '@/components/ui/money-field';
import { EmptyState } from '@/components/ui/states';
import { TextField } from '@/components/ui/text-field';
import { DateText, Ltr, MoneyText } from '@/components/ui/values';
import { allows } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { todayOf } from '@/lib/invoices/common';
import { deposits, unclear } from '@/lib/invoices/deposits';
import { moneySetting } from '@/lib/invoices/setting';
import { numberIn } from '@/lib/invoices/settle';
import { Head } from '../../products/parts';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { DayText, MoneyNav, one, Revision, summary, type Query } from '../parts';
import { askAgain, closeVisit, moveDeposit, saveDeposit } from './actions';

const STATUSES = ['open', 'matched', 'ignored'] as const;
const DONE = {
  saved: 'invoice.saved',
  asked: 'invoice.deposit.askDone',
  closed: 'invoice.deposit.closeDone',
} as const;

export default async function Deposits({ searchParams }: { searchParams: Query }) {
  if (!isForPilot()) notFound();
  const query = await searchParams;
  const status = STATUSES.find((name) => name === query.status) ?? 'open';
  const { why, found } = await look(async (scope, { access }) => ({
    business: scope.businessId,
    access,
    rows: await deposits(scope, status),
    lost: await unclear(scope),
    place: await todayOf(scope),
    currency: (await moneySetting(scope)).currency,
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, access, rows, lost, place, currency } = found;
  const { calendar, zone } = place;
  const mayWrite = allows(access, 'payment.record');
  const seesInvoices = allows(access, 'invoice.view');
  const money = (amount: bigint) => <MoneyText value={{ amount, currency }} t={t} />;
  const done = one(query.done);
  return (
    <div className="grid min-w-0 max-w-5xl gap-8">
      <Head
        title={t('invoice.deposit.title')}
        done={Object.hasOwn(DONE, done) ? t(DONE[done as keyof typeof DONE]) : null}
      />
      <MoneyNav now="deposits" access={access} t={t} />
      {lost.length > 0 && (
        <Section title={t('invoice.deposit.unclear')} text={t('invoice.deposit.unclearText')}>
          <ul className="divide-y divide-border border-y border-border">
            {lost.map((visit) => (
              <li key={visit.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                {money(visit.amount)}
                <DateText value={visit.createdAt} {...{ zone, t, calendar }} withTime />
                {visit.invoice && seesInvoices && (
                  <TextLink
                    href={'/app/invoices/' + visit.invoice.id}
                    className="inline-flex min-h-control items-center"
                  >
                    {t('invoice.one', { number: numberIn(visit.invoice, t.locale) })}
                  </TextLink>
                )}
                {visit.order && <span>{t('invoice.ofOrder', { number: visit.order.number })}</span>}
                <span className="min-w-0 text-xs break-all">
                  <bdi dir="ltr">{visit.reference}</bdi>
                </span>
                {mayWrite && (
                  <Form action={askAgain.bind(null, business, visit.id)} className="gap-1">
                    <SubmitButton variant="secondary">{t('invoice.deposit.ask')}</SubmitButton>
                  </Form>
                )}
                {mayWrite && (
                  <details className="basis-full">
                    <summary className="flex min-h-control cursor-pointer items-center text-sm text-link">
                      {t('invoice.deposit.close')}
                    </summary>
                    <Form action={closeVisit.bind(null, business, visit.id)} className="gap-2 pb-2">
                      <p className="max-w-xl text-sm text-secondary">
                        {t('invoice.deposit.closeText')}
                      </p>
                      <div>
                        <SubmitButton variant="secondary">
                          {t('invoice.deposit.closeGo')}
                        </SubmitButton>
                      </div>
                    </Form>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}
      <p className="max-w-xl text-secondary">{t('invoice.deposit.text')}</p>
      {mayWrite && (
        <details open={rows.length === 0 && status === 'open'}>
          <summary className={summary}>{t('invoice.deposit.make')}</summary>
          <Form action={saveDeposit.bind(null, business)} className="max-w-md py-3">
            <input type="hidden" name="nonce" value={randomUUID()} />
            <MoneyField name="amount" label={t('invoice.amount')} currency={currency} required />
            <DateField
              name="paidOn"
              label={t('invoice.deposit.paidOn')}
              zone={zone}
              calendar={calendar}
              defaultValue={place.today}
              max={place.today}
              required
            />
            <TextField
              name="text"
              label={t('invoice.deposit.about')}
              hint={t('invoice.deposit.aboutHint')}
              maxLength={300}
              autoComplete="off"
            />
            <TextField
              name="trace"
              kind="code"
              label={t('invoice.deposit.trace')}
              maxLength={60}
              autoComplete="off"
            />
            <div>
              <SubmitButton>{t('invoice.deposit.make')}</SubmitButton>
            </div>
          </Form>
        </details>
      )}
      <Section title={t(`invoice.deposit.status.${status}`)}>
        <p className="flex flex-wrap gap-x-6">
          {STATUSES.filter((name) => name !== status).map((name) => (
            <TextLink
              key={name}
              href={'/app/invoices/deposits?status=' + name}
              className="inline-flex min-h-control items-center"
            >
              {t(`invoice.deposit.status.${name}`)}
            </TextLink>
          ))}
        </p>
        {rows.length === 0 ? (
          status === 'open' && (
            <EmptyState title={t('invoice.deposit.emptyTitle')} text={t('invoice.deposit.text')} />
          )
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {rows.map((row) => (
              <li key={row.id} className="grid gap-2 py-4">
                <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="font-medium">{money(row.amount)}</span>
                  <DayText day={row.paidOn} t={t} calendar={calendar} />
                  {row.text && <span className="wrap-anywhere">{row.text}</span>}
                  {row.trace && (
                    <span className="text-sm text-secondary">
                      {t('invoice.deposit.trace')}: <Ltr>{row.trace}</Ltr>
                    </span>
                  )}
                  {row.invoice && seesInvoices && (
                    <TextLink
                      href={'/app/invoices/' + row.invoice.id}
                      className="inline-flex min-h-control items-center"
                    >
                      {t('invoice.one', { number: numberIn(row.invoice, t.locale) })}
                    </TextLink>
                  )}
                </p>
                {status === 'open' && row.found.length === 0 && (
                  <p className="text-sm text-secondary">{t('invoice.deposit.none')}</p>
                )}
                {row.found.map((fits) => (
                  <div key={fits.id} className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    {mayWrite ? (
                      <Form action={moveDeposit.bind(null, business, 'match')} className="gap-1">
                        <Revision of={row} />
                        <input type="hidden" name="invoiceId" value={fits.id} />
                        <SubmitButton variant="secondary">
                          {t('invoice.deposit.matchOne', { number: numberIn(fits, t.locale) })}
                        </SubmitButton>
                      </Form>
                    ) : (
                      <span>{t('invoice.one', { number: numberIn(fits, t.locale) })}</span>
                    )}
                    <span className="text-sm wrap-anywhere">
                      {fits.name} · {t('invoice.open')}: {money(fits.open)}
                    </span>
                    <span className="text-sm text-secondary">
                      {t(`invoice.deposit.why.${fits.why}`)}
                    </span>
                  </div>
                ))}
                {mayWrite && status !== 'matched' && (
                  <Form
                    action={moveDeposit.bind(null, business, status === 'open' ? 'ignore' : 'undo')}
                    className="gap-1"
                  >
                    <Revision of={row} />
                    <div>
                      <SubmitButton variant="quiet">
                        {t(status === 'open' ? 'invoice.deposit.ignore' : 'invoice.deposit.undo')}
                      </SubmitButton>
                    </div>
                  </Form>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
