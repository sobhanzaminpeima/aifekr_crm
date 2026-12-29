import { ChevronLeft } from 'lucide-react';
import NextLink from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { cx } from '@/components/ui/cx';
import { Table } from '@/components/ui/table';
import { TextArea, TextField } from '@/components/ui/text-field';
import { DateText, Ltr, MoneyText, NumberText } from '@/components/ui/values';
import { allows, grantOf, type Access } from '@/lib/access';
import { AppError } from '@/lib/errors';
import type { Translate } from '@/lib/i18n/translate';
import type { InvoiceState } from '@/lib/invoices/balance';
import type { historyOf, Party } from '@/lib/invoices/common';
import type { invoices } from '@/lib/invoices/invoices';
import { numberIn } from '@/lib/invoices/settle';
import type { CurrencyCode } from '@/lib/money';
import { formatPhone } from '@/lib/phone';
import { percentText } from '@/lib/shop/catalog';
import { formatDay, type Calendar, type Day } from '@/lib/time';
import { messagesOf } from '@/messages';

/** For the page of one paper: an address that leads nowhere is "not found", not a mistake. */
export async function orNothing<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof AppError && error.code === 'not_found') notFound();
    throw error;
  }
}

export const DayText = ({ day, t, calendar }: { day: Day; t: Translate; calendar: Calendar }) => (
  <time dateTime={day} className="whitespace-nowrap">
    <bdi>{formatDay(day, t.locale, undefined, calendar)}</bdi>
  </time>
);

const PLACES = [
  { key: 'invoices', href: '/app/invoices', action: 'invoice.view' },
  { key: 'cheques', href: '/app/cheques', action: 'payment.view' },
  { key: 'deposits', href: '/app/invoices/deposits', action: 'payment.view' },
  { key: 'assistant', href: '/app/invoices/assistant', action: 'agent.finance' },
] as const;
/** The parts of the money area. Each is a page of its own. */
export function MoneyNav({
  now,
  access,
  t,
}: {
  now: (typeof PLACES)[number]['key'];
  access: Access;
  t: Translate;
}) {
  const bank = grantOf(access, 'payment.view');
  const seesBank = bank?.branches === 'all' && bank.owner === null;
  const seen = PLACES.filter(
    ({ key, action }) => allows(access, action) && (key !== 'deposits' || seesBank),
  );
  if (seen.length < 2) return null;
  return (
    <nav aria-label={t('invoice.tabs.label')} className="border-b border-border">
      <ul className="flex flex-wrap">
        {seen.map(({ key, href }) => (
          <li key={key} className="shrink-0">
            <NextLink
              href={href}
              aria-current={key === now ? 'page' : undefined}
              className={cx(
                'flex min-h-control items-center border-b-2 px-4 text-sm -outline-offset-2',
                key === now
                  ? 'border-accent font-medium'
                  : 'border-transparent text-secondary hover:text-primary',
              )}
            >
              {t(`invoice.tabs.${key}`)}
            </NextLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const TONES: Record<InvoiceState | 'credit', BadgeTone> = {
  draft: 'neutral',
  open: 'warning',
  overdue: 'danger',
  part: 'warning',
  paid: 'success',
  credited: 'neutral',
  refund: 'danger',
  credit: 'info',
};
export const InvoiceBadge = ({ state, t }: { state: InvoiceState | 'credit'; t: Translate }) => (
  <Badge tone={TONES[state]}>{t(`invoice.states.${state}`)}</Badge>
);

type Row = Awaited<ReturnType<typeof invoices>>[number];
export const nameOfInvoice = (
  row: { kind: string; year: number | null; number: number | null },
  t: Translate,
): string => {
  if (row.number === null) return t('invoice.draftOne');
  const number = numberIn(row, t.locale);
  return row.kind === 'credit'
    ? `${t('invoice.states.credit')} ${number}`
    : t('invoice.one', { number });
};
export function InvoiceList({
  rows,
  t,
  calendar,
  zone,
  withName = true,
}: {
  rows: Row[];
  t: Translate;
  calendar: Calendar;
  zone: string;
  withName?: boolean;
}) {
  return (
    <Table
      caption={t('invoice.title')}
      rows={rows}
      rowKey={({ id }) => id}
      columns={[
        {
          key: 'number',
          header: t('invoice.number'),
          cell: (row) => (
            <TextLink
              href={'/app/invoices/' + row.id}
              className="-my-2 inline-flex min-h-control items-center py-2 @xl:my-0 @xl:min-h-8 @xl:py-0"
            >
              {nameOfInvoice(row, t)}
            </TextLink>
          ),
        },
        ...(withName
          ? [{ key: 'who', header: t('invoice.who'), cell: ({ name }: Row) => name }]
          : []),
        {
          key: 'state',
          header: t('invoice.state'),
          cell: ({ state }) => <InvoiceBadge state={state} t={t} />,
        },
        {
          key: 'day',
          header: t('invoice.day'),
          wideOnly: true,
          cell: ({ at }) => <DateText value={at} zone={zone} t={t} calendar={calendar} />,
        },
        {
          key: 'due',
          header: t('invoice.dueOn'),
          cell: ({ dueOn }) =>
            dueOn ? <DayText day={dueOn} t={t} calendar={calendar} /> : <span aria-hidden>—</span>,
        },
        {
          key: 'total',
          header: t('invoice.total'),
          numeric: true,
          cell: ({ total, currency }) => <MoneyText value={{ amount: total, currency }} t={t} />,
        },
        {
          key: 'open',
          header: t('invoice.open'),
          numeric: true,
          cell: ({ open, owed, currency }) => (
            <MoneyText value={{ amount: open - owed, currency }} t={t} />
          ),
        },
      ]}
    />
  );
}

type Line = {
  position: number;
  title: string;
  unit: string | null;
  quantity: number;
  unitPrice: bigint;
  discount: bigint;
  tax: bigint;
  taxRate: number;
  total: bigint;
  /** How many of it went back. */
  credited?: number;
};
/** The goods on a paper, and under them what they cost. */
export function PaperLines({
  lines,
  currency,
  t,
}: {
  lines: readonly Line[];
  currency: CurrencyCode;
  t: Translate;
}) {
  const money = (amount: bigint) => <MoneyText value={{ amount, currency }} t={t} />;
  return (
    <Table
      caption={t('invoice.lines')}
      rows={lines}
      rowKey={({ position }) => String(position)}
      columns={[
        {
          key: 'what',
          header: t('invoice.form.what'),
          cell: ({ title, credited }) => (
            <span className="wrap-anywhere">
              {title}
              {!!credited && (
                <span className="block text-xs text-secondary">
                  {t('invoice.credited')}: <NumberText value={credited} t={t} />
                </span>
              )}
            </span>
          ),
        },
        {
          key: 'count',
          header: t('invoice.form.count'),
          numeric: true,
          cell: ({ quantity, unit }) => (
            <>
              <NumberText value={quantity} t={t} /> {unit}
            </>
          ),
        },
        {
          key: 'price',
          header: t('invoice.form.price'),
          numeric: true,
          cell: ({ unitPrice }) => money(unitPrice),
        },
        {
          key: 'tax',
          header: t('invoice.tax'),
          numeric: true,
          wideOnly: true,
          cell: ({ tax, taxRate }) =>
            taxRate > 0 ? (
              <>
                {money(tax)}{' '}
                <span className="text-xs text-secondary">
                  <bdi>{percentText(taxRate, t.locale)}</bdi>
                </span>
              </>
            ) : (
              <span aria-hidden>—</span>
            ),
        },
        {
          key: 'sum',
          header: t('invoice.total'),
          numeric: true,
          cell: ({ total }) => money(total),
        },
      ]}
    />
  );
}

export const SumLine = ({
  label,
  children,
  strong,
}: {
  label: string;
  children: ReactNode;
  strong?: boolean;
}) => (
  <div
    className={cx(
      'flex justify-between gap-4 px-3',
      strong && 'border-t border-field-border pt-2 text-md font-bold',
    )}
  >
    <dt>{label}</dt>
    <dd className="text-end">{children}</dd>
  </div>
);
type Sums = {
  subtotal: bigint;
  discountTotal: bigint;
  taxTotal: bigint;
  shipping: bigint;
  total: bigint;
};
/** From the goods to the last amount. More lines, such as what was paid, come after it. */
export function PaperSums({
  sums,
  lines,
  currency,
  t,
  children,
}: {
  sums: Sums;
  lines: readonly { tax: bigint; taxIncluded: boolean }[];
  currency: CurrencyCode;
  t: Translate;
  children?: ReactNode;
}) {
  const money = (amount: bigint) => <MoneyText value={{ amount, currency }} t={t} />;
  const added = lines.reduce((all, one) => (one.taxIncluded ? all : all + one.tax), 0n);
  const inside = sums.taxTotal - added;
  return (
    <dl className="grid gap-2">
      <SumLine label={t('invoice.subtotal')}>{money(sums.subtotal)}</SumLine>
      {sums.discountTotal > 0n && (
        <SumLine label={t('invoice.discount')}>{money(-sums.discountTotal)}</SumLine>
      )}
      {added > 0n && <SumLine label={t('invoice.tax')}>{money(added)}</SumLine>}
      {sums.shipping > 0n && (
        <SumLine label={t('invoice.shipping')}>{money(sums.shipping)}</SumLine>
      )}
      <SumLine label={t('invoice.pay')} strong>
        {money(sums.total)}
      </SumLine>
      {inside > 0n && <SumLine label={t('invoice.taxInside')}>{money(inside)}</SumLine>}
      {children}
    </dl>
  );
}

/** Who stands on the paper. */
export function PartyText({ party, t }: { party: Party; t: Translate }) {
  const signs = [
    ['nationalId', party.nationalId],
    ['economicCode', party.economicCode],
    ['postalCode', party.postalCode],
  ] as const;
  return (
    <div className="grid gap-1 text-sm">
      <p className="text-md font-medium wrap-anywhere">{party.name}</p>
      {party.phone && (
        <p>
          <Ltr>{formatPhone(party.phone, t.locale)}</Ltr>
        </p>
      )}
      {signs.map(
        ([name, value]) =>
          value && (
            <p key={name}>
              {t(`invoice.form.${name}`)}: <Ltr>{value}</Ltr>
            </p>
          ),
      )}
      {party.address && <p className="whitespace-pre-line wrap-anywhere">{party.address}</p>}
    </div>
  );
}
/** The same as fields. `name` differs for the seller, whose name may stay empty. */
export function PartyFields({
  party,
  t,
  nameLabel,
  nameHint,
}: {
  party: Party;
  t: Translate;
  nameLabel: string;
  nameHint?: string;
}) {
  const code = (name: 'nationalId' | 'economicCode' | 'postalCode', most: number) => (
    <TextField
      name={name}
      kind="code"
      label={t(`invoice.form.${name}`)}
      defaultValue={party[name]}
      maxLength={most}
      autoComplete="off"
    />
  );
  return (
    <div className="grid items-start gap-5 sm:grid-cols-2">
      <TextField
        name="name"
        label={nameLabel}
        hint={nameHint}
        defaultValue={party.name}
        required={!nameHint}
        maxLength={200}
        autoComplete="off"
      />
      <TextField
        name="phone"
        kind="phone"
        label={t('invoice.form.phone')}
        defaultValue={party.phone && formatPhone(party.phone, t.locale)}
        autoComplete="off"
      />
      {code('nationalId', 20)}
      {code('economicCode', 20)}
      {code('postalCode', 14)}
      <div className="sm:col-span-2">
        <TextArea
          name="address"
          label={t('invoice.form.address')}
          defaultValue={party.address}
          rows={2}
          maxLength={500}
        />
      </div>
    </div>
  );
}

type Events = Awaited<ReturnType<typeof historyOf>>;
type EventName = keyof typeof messagesOf.fa.invoice.events;
const isEvent = (kind: string): kind is EventName =>
  Object.hasOwn(messagesOf.fa.invoice.events, kind);
const textIn = (data: unknown, name: string): string | null => {
  const value = data && typeof data === 'object' ? (data as Record<string, unknown>)[name] : null;
  return typeof value === 'string' ? value : null;
};
/** What happened to a paper, the newest first. */
export function History({
  events,
  zone,
  t,
  calendar,
  currency,
}: {
  events: Events;
  zone: string;
  t: Translate;
  calendar: Calendar;
  currency?: CurrencyCode;
}) {
  return (
    <ol className="grid gap-2 text-sm">
      {events.map(({ id, kind, data, createdAt }) => {
        if (!isEvent(kind)) return null;
        const amount = textIn(data, 'amount');
        const reason = textIn(data, 'reason');
        return (
          <li key={id} className="flex flex-wrap gap-x-3">
            <span className="text-secondary">
              <DateText value={createdAt} zone={zone} t={t} calendar={calendar} withTime />
            </span>
            <span className="wrap-anywhere">
              {t(`invoice.events.${kind}`)}
              {amount && currency && /^\d+$/.test(amount) && (
                <>
                  {' · '}
                  <MoneyText value={{ amount: BigInt(amount), currency }} t={t} />
                </>
              )}
              {reason && ` · ${reason}`}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** The first step of a new paper: for whom. */
export function ChooseCustomer({
  page,
  q,
  people,
  mayAdd,
  t,
}: {
  page: string;
  q: string;
  people: readonly { id: string; name: string }[];
  mayAdd: boolean;
  t: Translate;
}) {
  return (
    <>
      <div className="grid gap-1">
        <h2 className="text-lg">{t('invoice.form.whoTitle')}</h2>
        <p className="text-sm text-secondary">{t('invoice.form.whoText')}</p>
      </div>
      <form role="search" action={page} className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <TextField
            name="q"
            label={t('invoice.form.whoSearch')}
            defaultValue={q}
            maxLength={200}
            autoComplete="off"
          />
        </div>
        <Button type="submit">{t('invoice.find')}</Button>
      </form>
      {people.length > 0 ? (
        <ul className="divide-y divide-border border-y border-border">
          {people.map(({ id, name }) => (
            <li key={id}>
              <NextLink
                href={`${page}?customer=${id}`}
                className="flex min-h-14 items-center gap-3 py-2 hover:text-accent"
              >
                <span className="min-w-0 grow font-medium wrap-anywhere">{name}</span>
                <ChevronLeft aria-hidden className="size-4 shrink-0 text-muted ltr:-scale-x-100" />
              </NextLink>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-secondary">{t('invoice.form.whoNone')}</p>
      )}
      {mayAdd && (
        <div>
          <ButtonLink href="/app/customers/new">{t('shop.orders.newCustomer')}</ButtonLink>
        </div>
      )}
    </>
  );
}
export const ForCustomer = ({ name, page, t }: { name: string; page: string; t: Translate }) => (
  <p className="-mt-5 flex flex-wrap items-center gap-x-4">
    <span className="wrap-anywhere">
      {t('invoice.who')}: {name}
    </span>
    <TextLink href={page} className="inline-flex min-h-control items-center text-sm">
      {t('invoice.form.changeWho')}
    </TextLink>
  </p>
);

export const Revision = ({ of }: { of: { id: string; version: number } }) => (
  <>
    <input type="hidden" name="id" value={of.id} />
    <input type="hidden" name="version" value={of.version} />
  </>
);
export const summary = 'flex min-h-control cursor-pointer items-center font-medium text-accent';
/** One question of the address, or nothing. */
export const one = (value: string | string[] | undefined): string =>
  typeof value === 'string' ? value.slice(0, 200) : '';
export type Query = Promise<Record<string, string | string[] | undefined>>;
