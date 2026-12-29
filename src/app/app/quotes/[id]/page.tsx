import { notFound } from 'next/navigation';
import { z } from 'zod';
import { ButtonLink, FrameLink, TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { DateText, MoneyText } from '@/components/ui/values';
import { allows } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { todayOf } from '@/lib/invoices/common';
import { quoteById } from '@/lib/invoices/quotes';
import { formatNumber } from '@/lib/text/digits';
import {
  DayText,
  History,
  nameOfInvoice,
  one,
  orNothing,
  PaperLines,
  PaperSums,
  PartyText,
  Revision,
  summary,
  type Query,
} from '../../invoices/parts';
import { Head } from '../../products/parts';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { keepAsTemplate, moveQuote } from '../actions';
import { QuoteBadge } from '../state';

const DONE = { saved: 'invoice.saved', template: 'invoice.quote.templateSaved' } as const;

export default async function QuotePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Query;
}) {
  if (!isForPilot()) notFound();
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const query = await searchParams;
  const asked = Number(query.round);
  const round = Number.isSafeInteger(asked) && asked > 0 ? asked : undefined;
  const done = one(query.done);
  const { why, found } = await look(async (scope, { access, modules }) => ({
    business: scope.businessId,
    row: await orNothing(() => quoteById(scope, id, round)),
    calendar: (await todayOf(scope)).calendar,
    shop: modules.has('shop'),
    contracts: allows(access, 'contract.edit'),
    invoices: allows(access, 'invoice.view'),
    orders: allows(access, 'order.view') && modules.has('shop'),
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, row, calendar } = found;
  const { shown, currency, state, may, zone } = row;
  const isNewest = shown.round === row.round;
  const number = (value: number) => formatNumber(value, t.locale);
  const act = (
    to: Parameters<typeof moveQuote>[1],
    label: string,
    variant: 'primary' | 'secondary' = 'secondary',
  ) => (
    <Form action={moveQuote.bind(null, business, to)} className="gap-1">
      <Revision of={row} />
      <SubmitButton variant={variant}>{label}</SubmitButton>
    </Form>
  );
  const isWaiting = state === 'sent' || state === 'accepted';
  const isGoods = shown.lines.every(({ variantId }) => variantId !== null);
  return (
    <div className="grid min-w-0 max-w-3xl gap-8">
      <Head
        title={t('invoice.quote.one', { number: row.number })}
        back={{ href: '/app/quotes', label: t('invoice.quote.title') }}
        done={Object.hasOwn(DONE, done) ? t(DONE[done as keyof typeof DONE]) : null}
      >
        {may.edit && isNewest && state !== 'converted' && (
          <ButtonLink href={`/app/quotes/${id}/edit`}>{t('invoice.edit')}</ButtonLink>
        )}
        <FrameLink href={`/app/quotes/${id}/pdf?round=${shown.round}`} download>
          {t('invoice.pdf')}
        </FrameLink>
      </Head>
      <div className="-mt-5 grid gap-1">
        <p className="text-lg wrap-anywhere">{row.title}</p>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <QuoteBadge state={state} t={t} />
          <span>
            {t('invoice.quote.validUntil')}:{' '}
            <DayText day={shown.validUntil} t={t} calendar={calendar} />
          </span>
          {row.versions.length > 1 && (
            <span>{t('invoice.quote.round', { round: number(shown.round) })}</span>
          )}
        </p>
        <p className="flex flex-wrap items-center gap-x-4">
          {may.openCustomer ? (
            <TextLink
              href={'/app/customers/' + row.contact.id}
              className="inline-flex min-h-control items-center wrap-anywhere"
            >
              {row.contact.name}
            </TextLink>
          ) : (
            <span className="wrap-anywhere">{row.contact.name}</span>
          )}
          {row.invoice && found.invoices && (
            <TextLink
              href={'/app/invoices/' + row.invoice.id}
              className="inline-flex min-h-control items-center"
            >
              {nameOfInvoice({ ...row.invoice, kind: 'invoice' }, t)}
            </TextLink>
          )}
          {row.order && found.orders && (
            <TextLink
              href={'/app/orders/' + row.order.id}
              className="inline-flex min-h-control items-center"
            >
              {t('invoice.ofOrder', { number: row.order.number })}
            </TextLink>
          )}
        </p>
        {row.reason && <p className="text-secondary wrap-anywhere">{row.reason}</p>}
      </div>

      {!isNewest && (
        <p className="flex flex-wrap items-center gap-x-4 rounded-md bg-warning-soft px-4 py-2">
          {t('invoice.quote.oldRound', { round: number(row.round) })}
          <TextLink href={'/app/quotes/' + id} className="inline-flex min-h-control items-center">
            {t('invoice.quote.seeNew')}
          </TextLink>
        </p>
      )}

      {isNewest && state !== 'converted' && (
        <section className="grid gap-4 border-y border-border py-5 empty:hidden">
          {may.edit && state === 'draft' && (
            <div className="grid gap-2">
              {act('send', t('invoice.quote.send'), 'primary')}
              <p className="text-sm text-secondary">{t('invoice.quote.sendHint')}</p>
            </div>
          )}
          {isWaiting && may.edit && (
            <>
              <div className="flex flex-wrap gap-3">
                {state === 'sent' && act('accept', t('invoice.quote.accept'), 'primary')}
                {may.invoice &&
                  act(
                    'invoice',
                    t('invoice.quote.toInvoice'),
                    state === 'accepted' ? 'primary' : 'secondary',
                  )}
                {may.order && found.shop && isGoods && act('order', t('invoice.quote.toOrder'))}
                {found.contracts && (
                  <ButtonLink
                    href={{
                      pathname: '/app/contracts/new',
                      query: { customer: row.contact.id, quote: id },
                    }}
                  >
                    {t('invoice.quote.toContract')}
                  </ButtonLink>
                )}
              </div>
              {may.order && found.shop && !isGoods && (
                <p className="text-sm text-secondary">{t('invoice.quote.orderHint')}</p>
              )}
            </>
          )}
          {may.edit && (state === 'sent' || state === 'expired') && (
            <details>
              <summary className={summary}>{t('invoice.quote.decline')}</summary>
              <Form action={moveQuote.bind(null, business, 'decline')} className="max-w-md py-3">
                <Revision of={row} />
                <TextField
                  name="reason"
                  label={t('invoice.quote.why')}
                  maxLength={300}
                  autoComplete="off"
                />
                <div>
                  <SubmitButton>{t('invoice.quote.decline')}</SubmitButton>
                </div>
              </Form>
            </details>
          )}
        </section>
      )}

      <Section title={t('invoice.lines')}>
        <PaperLines lines={shown.lines} currency={currency} t={t} />
        <PaperSums sums={shown} lines={shown.lines} currency={currency} t={t} />
        {shown.note && <p className="whitespace-pre-line wrap-anywhere">{shown.note}</p>}
      </Section>
      <Section title={t('invoice.buyer')}>
        <PartyText party={shown.buyer} t={t} />
      </Section>

      <div className="grid">
        {row.versions.length > 1 && (
          <details className="border-t border-border py-2">
            <summary className={summary}>{t('invoice.quote.versions')}</summary>
            <ul className="divide-y divide-border py-2">
              {row.versions.map((version) => (
                <li key={version.round} className="flex flex-wrap items-center gap-x-4 py-1">
                  <TextLink
                    href={`/app/quotes/${id}?round=${version.round}`}
                    className="inline-flex min-h-control items-center"
                  >
                    {t('invoice.quote.round', { round: number(version.round) })}
                  </TextLink>
                  <MoneyText value={{ amount: version.total, currency }} t={t} />
                  {version.sentAt && (
                    <span className="text-sm text-secondary">
                      {t('invoice.events.sent')}:{' '}
                      <DateText value={version.sentAt} {...{ zone, t, calendar }} />
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}
        {may.edit && isNewest && (
          <details className="border-t border-border py-2">
            <summary className={summary}>{t('invoice.quote.asTemplate')}</summary>
            <Form action={keepAsTemplate.bind(null, business, id)} className="max-w-md py-3">
              <TextField
                name="name"
                label={t('invoice.quote.templateName')}
                defaultValue={row.title.slice(0, 120)}
                required
                maxLength={120}
                autoComplete="off"
              />
              <div>
                <SubmitButton>{t('invoice.quote.asTemplate')}</SubmitButton>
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
