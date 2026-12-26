import { notFound } from 'next/navigation';
import { z } from 'zod';
import { ButtonLink, FrameLink, TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { DateField } from '@/components/ui/date/date-field';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { allows } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { todayOf } from '@/lib/invoices/common';
import { contractById } from '@/lib/invoices/contracts';
import { formatNumber } from '@/lib/text/digits';
import { formatDay } from '@/lib/time';
import {
  DayText,
  History,
  one,
  orNothing,
  Revision,
  summary,
  type Query,
} from '../../invoices/parts';
import { Head } from '../../products/parts';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { changeContract, keepText } from '../actions';
import { labelOf } from '../form';
import { ContractBadge } from '../state';

const DONE = { saved: 'invoice.saved', template: 'invoice.quote.templateSaved' } as const;

export default async function ContractPage({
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
  const { why, found } = await look(async (scope, { access }) => ({
    business: scope.businessId,
    row: await orNothing(() => contractById(scope, id, round)),
    place: await todayOf(scope),
    customers: allows(access, 'customer.view'),
    quotes: allows(access, 'quote.view'),
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, row, place } = found;
  const { calendar, zone, today } = place;
  const { shown, status, mayEdit } = row;
  const isNewest = shown.round === row.round;
  const isOpen = status === 'draft' || status === 'sent';
  const number = (value: number) => formatNumber(value, t.locale);
  const days = [
    ['startsOn', row.startsOn],
    ['endsOn', row.endsOn],
  ] as const;
  return (
    <div className="grid min-w-0 max-w-3xl gap-8">
      <Head
        title={t('invoice.contract.one', { number: row.number })}
        back={{ href: '/app/contracts', label: t('invoice.contract.title') }}
        done={Object.hasOwn(DONE, done) ? t(DONE[done as keyof typeof DONE]) : null}
      >
        {mayEdit && isNewest && isOpen && (
          <ButtonLink href={`/app/contracts/${id}/edit`}>{t('invoice.edit')}</ButtonLink>
        )}
        <FrameLink href={`/app/contracts/${id}/pdf?round=${shown.round}`} download>
          {t('invoice.pdf')}
        </FrameLink>
      </Head>
      <div className="-mt-5 grid gap-1">
        <p className="text-lg wrap-anywhere">{row.title}</p>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <ContractBadge status={status} t={t} />
          {days.map(
            ([name, day]) =>
              day && (
                <span key={name}>
                  {t(`invoice.contract.${name}`)}: <DayText {...{ day, t, calendar }} />
                </span>
              ),
          )}
          {row.versions.length > 1 && (
            <span>{t('invoice.quote.round', { round: number(shown.round) })}</span>
          )}
        </p>
        <p className="flex flex-wrap items-center gap-x-4">
          {found.customers ? (
            <TextLink
              href={'/app/customers/' + row.contact.id}
              className="inline-flex min-h-control items-center wrap-anywhere"
            >
              {row.contact.name}
            </TextLink>
          ) : (
            <span className="wrap-anywhere">{row.contact.name}</span>
          )}
          {row.quote && found.quotes && (
            <TextLink
              href={'/app/quotes/' + row.quote.id}
              className="inline-flex min-h-control items-center"
            >
              {t('invoice.ofQuote', { number: row.quote.number })}
            </TextLink>
          )}
        </p>
        {row.signedOn && (
          <p>
            {t('invoice.contract.signedAt', {
              day: formatDay(row.signedOn, t.locale, 'long', calendar),
            })}
          </p>
        )}
        {row.reason && <p className="text-secondary wrap-anywhere">{row.reason}</p>}
      </div>
      {!isNewest && (
        <p className="flex flex-wrap items-center gap-x-4 rounded-md bg-warning-soft px-4 py-2">
          {t('invoice.quote.oldRound', { round: number(row.round) })}
          <TextLink
            href={'/app/contracts/' + id}
            className="inline-flex min-h-control items-center"
          >
            {t('invoice.quote.seeNew')}
          </TextLink>
        </p>
      )}
      {isNewest && shown.missing.length > 0 && isOpen && (
        <p className="rounded-md bg-warning-soft px-4 py-3">
          {t('invoice.contract.missing', {
            names: shown.missing
              .map((name) => labelOf(name, t))
              .join(t.locale === 'fa' ? '، ' : ', '),
          })}
        </p>
      )}
      {mayEdit && isNewest && isOpen && (
        <section className="grid gap-4 border-y border-border py-5">
          {status === 'draft' && (
            <Form action={changeContract.bind(null, business, 'sent')} className="gap-2">
              <Revision of={row} />
              <div>
                <SubmitButton>{t('invoice.contract.send')}</SubmitButton>
              </div>
              <p className="text-sm text-secondary">{t('invoice.contract.sendHint')}</p>
            </Form>
          )}
          {status === 'sent' && (
            <Form action={changeContract.bind(null, business, 'signed')} className="max-w-md">
              <Revision of={row} />
              <DateField
                name="on"
                label={t('invoice.contract.signedOn')}
                hint={t('invoice.contract.digital')}
                zone={zone}
                calendar={calendar}
                defaultValue={today}
                max={today}
              />
              <div>
                <SubmitButton>{t('invoice.contract.sign')}</SubmitButton>
              </div>
            </Form>
          )}
          <details>
            <summary className={summary}>{t('invoice.contract.cancel')}</summary>
            <Form
              action={changeContract.bind(null, business, 'cancelled')}
              className="max-w-md py-3"
            >
              <Revision of={row} />
              <TextField
                name="reason"
                label={t('invoice.contract.why')}
                maxLength={300}
                autoComplete="off"
              />
              <div>
                <SubmitButton variant="danger">{t('invoice.contract.cancel')}</SubmitButton>
              </div>
            </Form>
          </details>
        </section>
      )}
      <Section title={t('invoice.contract.body')}>
        <div className="rounded-lg border border-border bg-surface-1 p-4 sm:p-8">
          <p className="whitespace-pre-line wrap-anywhere">{shown.text}</p>
        </div>
        <p className="text-sm text-secondary">{t('invoice.contract.legal')}</p>
      </Section>
      <div className="grid">
        {row.versions.length > 1 && (
          <details className="border-t border-border py-2">
            <summary className={summary}>{t('invoice.quote.versions')}</summary>
            <ul className="py-2">
              {row.versions.map((version) => (
                <li key={version.round}>
                  <TextLink
                    href={`/app/contracts/${id}?round=${version.round}`}
                    className="inline-flex min-h-control items-center"
                  >
                    {t('invoice.quote.round', { round: number(version.round) })}
                  </TextLink>
                </li>
              ))}
            </ul>
          </details>
        )}
        {mayEdit && (
          <details className="border-t border-border py-2">
            <summary className={summary}>{t('invoice.contract.asTemplate')}</summary>
            <Form action={keepText.bind(null, business, id)} className="max-w-md py-3">
              <TextField
                name="name"
                label={t('invoice.quote.templateName')}
                defaultValue={row.title.slice(0, 120)}
                required
                maxLength={120}
                autoComplete="off"
              />
              <div>
                <SubmitButton>{t('invoice.contract.asTemplate')}</SubmitButton>
              </div>
            </Form>
          </details>
        )}
        <details className="border-y border-border py-2">
          <summary className={summary}>{t('invoice.history')}</summary>
          <div className="py-3">
            <History events={row.events} {...{ zone, t, calendar }} />
          </div>
        </details>
      </div>
    </div>
  );
}
