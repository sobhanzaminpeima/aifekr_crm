import { notFound } from 'next/navigation';
import { z } from 'zod';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { RadioGroup } from '@/components/ui/choice';
import { DateField } from '@/components/ui/date/date-field';
import { Form, SubmitButton } from '@/components/ui/form';
import { MoneyField } from '@/components/ui/money-field';
import { EmptyState } from '@/components/ui/states';
import { SelectField, TextArea, TextField } from '@/components/ui/text-field';
import { Ltr, MoneyText } from '@/components/ui/values';
import { allows } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { cheques, CHEQUE_STATUSES, dues, type ChequeStatus } from '@/lib/invoices/cheques';
import { todayOf } from '@/lib/invoices/common';
import { invoiceById } from '@/lib/invoices/invoices';
import { moneySetting } from '@/lib/invoices/setting';
import { numberIn } from '@/lib/invoices/settle';
import { addDays, addMonths, isDay, monthName, partsOf, periodDays, type Day } from '@/lib/time';
import { localDigits } from '@/lib/text/digits';
import {
  DayText,
  MoneyNav,
  one,
  orNothing,
  Revision,
  summary,
  type Query,
} from '../invoices/parts';
import { Head } from '../products/parts';
import { Blocked } from '../settings/blocked';
import { look } from '../settings/work';
import { changeCheque, saveCheque } from './actions';
import { DueMonth } from './month';

const TONES: Record<ChequeStatus, BadgeTone> = {
  pending: 'neutral',
  deposited: 'info',
  cleared: 'success',
  bounced: 'danger',
  returned: 'neutral',
};
const DIRECTIONS = ['received', 'issued'] as const;

export default async function Cheques({ searchParams }: { searchParams: Query }) {
  if (!isForPilot()) notFound();
  const query = await searchParams;
  const q = one(query.q);
  const status = CHEQUE_STATUSES.find((name) => name === query.status) ?? null;
  const direction = DIRECTIONS.find((name) => name === query.direction) ?? null;
  const forInvoice = z.uuid().safeParse(query.invoice).data;
  const { why, found } = await look(async (scope, { access }) => {
    const place = await todayOf(scope);
    const asked = one(query.month);
    const month = periodDays(isDay(asked) ? asked : place.today, 'month', place.calendar);
    return {
      business: scope.businessId,
      access,
      place,
      month: month.from,
      rows: await cheques(scope, { q, status, direction }),
      dues: await dues(scope, { from: month.from, to: addDays(month.next, -1) }),
      currency: (await moneySetting(scope)).currency,
      invoice: forInvoice ? await orNothing(() => invoiceById(scope, forInvoice)) : null,
    };
  });
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, access, place, month, rows, currency, invoice } = found;
  const { calendar, zone } = place;
  const mayWrite = allows(access, 'payment.record');
  const monthLink = (step: -1 | 1) => ({
    pathname: '/app/cheques',
    query: { month: addMonths(month, step, calendar) },
    hash: 'calendar',
  });
  const isFiltered = q || status || direction;
  const day = (value: Day) => <DayText day={value} t={t} calendar={calendar} />;
  const title = `${monthName(month, t.locale, calendar)} ${localDigits(partsOf(month, calendar).year, t.locale)}`;
  return (
    <div className="grid min-w-0 max-w-5xl gap-8">
      <Head
        title={t('invoice.cheque.title')}
        done={query.done === 'saved' ? t('invoice.saved') : null}
      />
      <MoneyNav now="cheques" access={access} t={t} />
      {mayWrite && (
        <details open={invoice !== null} className="border-b border-border pb-2">
          <summary className={summary}>{t('invoice.cheque.make')}</summary>
          <Form
            key={rows.length}
            action={saveCheque.bind(null, business)}
            className="max-w-xl py-3"
          >
            {invoice ? (
              <>
                <input type="hidden" name="invoiceId" value={invoice.id} />
                <p>
                  <TextLink href={'/app/invoices/' + invoice.id}>
                    {t('invoice.cheque.forInvoice', { number: numberIn(invoice, t.locale) })}
                  </TextLink>
                </p>
                <p className="text-sm text-secondary">{t('invoice.cheque.clearHint')}</p>
              </>
            ) : (
              <RadioGroup
                name="direction"
                label={t('invoice.cheque.direction')}
                defaultValue="received"
                required
                options={DIRECTIONS.map((value) => ({
                  value,
                  label: t(`invoice.cheque.${value}`),
                }))}
              />
            )}
            <div className="grid items-start gap-5 sm:grid-cols-2">
              <TextField
                name="number"
                kind="code"
                label={t('invoice.cheque.number')}
                required
                maxLength={30}
                autoComplete="off"
              />
              <TextField
                name="sayad"
                kind="code"
                label={t('invoice.cheque.sayad')}
                hint={t('invoice.cheque.sayadHint')}
                maxLength={30}
                autoComplete="off"
              />
              <TextField
                name="bank"
                label={t('invoice.cheque.bank')}
                required
                maxLength={80}
                autoComplete="off"
              />
              <TextField
                name="holder"
                label={t('invoice.cheque.holder')}
                defaultValue={invoice?.buyer.name}
                required
                maxLength={200}
                autoComplete="off"
              />
              <MoneyField
                name="amount"
                label={t('invoice.amount')}
                currency={currency}
                defaultValue={
                  invoice && invoice.open > 0n ? { amount: invoice.open, currency } : undefined
                }
                required
              />
              <DateField
                name="dueOn"
                label={t('invoice.cheque.dueOn')}
                zone={zone}
                calendar={calendar}
                required
              />
            </div>
            <TextArea name="note" label={t('invoice.refundWhy')} rows={2} maxLength={500} />
            <div>
              <SubmitButton>{t('invoice.cheque.make')}</SubmitButton>
            </div>
          </Form>
        </details>
      )}

      {rows.length === 0 && !isFiltered ? (
        <EmptyState title={t('invoice.cheque.emptyTitle')} text={t('invoice.cheque.emptyText')} />
      ) : (
        <Section title={t('invoice.cheque.list')}>
          <form
            role="search"
            action="/app/cheques"
            className="grid items-end gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
          >
            <TextField name="q" defaultValue={q} label={t('invoice.search')} maxLength={200} />
            <SelectField
              name="direction"
              label={t('invoice.cheque.direction')}
              defaultValue={direction ?? ''}
              options={[
                { value: '', label: t('invoice.all') },
                ...DIRECTIONS.map((value) => ({ value, label: t(`invoice.cheque.${value}`) })),
              ]}
            />
            <SelectField
              name="status"
              label={t('invoice.state')}
              defaultValue={status ?? ''}
              options={[
                { value: '', label: t('invoice.all') },
                ...CHEQUE_STATUSES.map((value) => ({
                  value,
                  label: t(`invoice.cheque.statuses.${value}`),
                })),
              ]}
            />
            <Button type="submit">{t('invoice.find')}</Button>
          </form>
          {rows.length === 0 && <p className="text-secondary">{t('invoice.cheque.noMatch')}</p>}
          <ul className="divide-y divide-border border-y border-border">
            {rows.map((row) => (
              <li key={row.id} className="grid gap-1 py-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="font-medium">
                    <Ltr>{row.number}</Ltr>
                  </span>
                  <MoneyText value={{ amount: row.amount, currency: row.currency }} t={t} />
                  <span>{t(`invoice.cheque.${row.direction as 'received' | 'issued'}`)}</span>
                  <Badge tone={TONES[row.status]}>
                    {t(`invoice.cheque.statuses.${row.status}`)}
                  </Badge>
                  <span>
                    {t('invoice.dueOn')}: {day(row.dueOn)}
                  </span>
                  {row.isLate && <Badge tone="warning">{t('invoice.cheque.late')}</Badge>}
                </div>
                <p className="flex flex-wrap gap-x-4 text-sm text-secondary">
                  <span className="wrap-anywhere">{row.holder}</span>
                  <span className="wrap-anywhere">{row.bank}</span>
                  {row.sayad && (
                    <span>
                      {t('invoice.cheque.sayad')}: <Ltr>{row.sayad}</Ltr>
                    </span>
                  )}
                  {row.reason && <span className="wrap-anywhere">{row.reason}</span>}
                </p>
                {row.invoice && allows(access, 'invoice.view') && (
                  <p>
                    <TextLink
                      href={'/app/invoices/' + row.invoice.id}
                      className="inline-flex min-h-control items-center text-sm"
                    >
                      {t('invoice.cheque.forInvoice', { number: numberIn(row.invoice, t.locale) })}
                    </TextLink>
                  </p>
                )}
                {mayWrite && row.ways.length > 0 && (
                  <details>
                    <summary className={summary + ' text-sm'}>
                      {t('invoice.cheque.move', { number: row.number })}
                    </summary>
                    <Form action={changeCheque.bind(null, business)} className="max-w-md py-3">
                      <Revision of={row} />
                      <SelectField
                        name="to"
                        label={t('invoice.cheque.to')}
                        required
                        options={row.ways.map((value) => ({
                          value,
                          label: t(`invoice.cheque.statuses.${value}`),
                        }))}
                      />
                      <DateField
                        name="on"
                        label={t('invoice.cheque.on')}
                        hint={t('invoice.cheque.onHint')}
                        zone={zone}
                        calendar={calendar}
                        max={place.today}
                      />
                      <TextField
                        name="reason"
                        label={t('invoice.cheque.reason')}
                        maxLength={300}
                        autoComplete="off"
                      />
                      <div>
                        <SubmitButton>{t('ui.save')}</SubmitButton>
                      </div>
                    </Form>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <div id="calendar" className="scroll-mt-20">
        <Section
          title={t('invoice.cheque.calendar')}
          actions={
            <div className="flex flex-wrap gap-2">
              <ButtonLink href={monthLink(-1)} scroll={false}>
                {t('invoice.cheque.before')}
              </ButtonLink>
              <ButtonLink href={monthLink(1)} scroll={false}>
                {t('invoice.cheque.after')}
              </ButtonLink>
            </div>
          }
        >
          <DueMonth {...{ month, calendar, title, t }} today={place.today} dues={found.dues} />
        </Section>
      </div>
    </div>
  );
}
