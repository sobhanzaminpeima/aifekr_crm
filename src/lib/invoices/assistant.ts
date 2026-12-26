import { accessOf, allows, authorize, type Grant } from '@/lib/access';
import { onlyAllowed } from '@/lib/access/records';
import { raiseAlert } from '@/lib/alerts';
import { modulesOn, requireModule } from '@/lib/business/modules';
import type { TenantScope } from '@/lib/db';
import { parseEnv } from '@/lib/env';
import { announce } from '@/lib/events';
import { AppError } from '@/lib/errors';
import { formatMoney } from '@/lib/money';
import { payWay } from '@/lib/payment';
import { currencyOf } from '@/lib/shop/common';
import { wordsFor } from '@/lib/shop/notices';
import { openForOrder } from '@/lib/shop/payments';
import { ORDER_KEY, say } from '@/lib/shop/say';
import { localDigits } from '@/lib/text/digits';
import { addDays, formatDay, startOfDay } from '@/lib/time';
import { openOf } from './balance';
import { dateOf, dayOf, look, note, todayOf, within } from './common';
import { deposits, matchDeposit } from './deposits';
import { DUE, OWING, settledOf, type InvoiceRow } from './invoices';
import { linkFor, lockBoth } from './money';
import { numberIn } from './settle';
import { moneySetting } from './setting';

// What the finance assistant does: it finds, a person says yes, and the program writes the words and
// the amounts. No model has a part in it.

type Remind = { invoiceId: string; conversationId: string };
type Match = { invoiceId: string; depositId: string };

/** The invoice is open, and the chat is of its customer and may be written to. */
export async function remindTarget(s: TenantScope, grant: Grant, data: Remind): Promise<number> {
  await requireModule(s, 'invoices');
  const invoice = onlyAllowed(
    grant,
    await s.tx.invoice.findFirst({
      where: { id: data.invoiceId, kind: 'invoice', status: 'issued' },
    }),
  );
  if ((await owingOf(s, invoice)) <= 0n) throw new AppError('invoice.nothing');
  const chat = invoice.contactId ? await chatOf(s, invoice.contactId, data.conversationId) : null;
  if (!chat) throw new AppError('invoice.no_chat');
  return invoice.version;
}
/** As OWING says it for a list. */
async function owingOf(s: TenantScope, invoice: InvoiceRow): Promise<bigint> {
  if (!invoice.orderId) return openOf(invoice);
  const order = await s.tx.order.findFirst({ where: { id: invoice.orderId } });
  return order && order.status !== 'cancelled' ? openForOrder(s, order) : 0n;
}
const chatOf = ({ tx }: TenantScope, contactId: string, id?: string) =>
  tx.conversation.findFirst({
    where: {
      ...(id ? { id } : {}),
      contact: { OR: [{ id: contactId }, { mergedIntoId: contactId }] },
      deletedAt: null,
      humanOnly: false,
      optedOut: false,
      connection: { enabled: true, deletedAt: null },
    },
    orderBy: { lastInbound: 'desc' },
    select: { id: true },
  });

/** Runs when a person has said yes. The same request sends one message. */
export async function sendReminder(s: TenantScope, data: Remind, key: string): Promise<string> {
  const grant = await authorize(s, 'payment.link');
  const both = await lockBoth(s, data.invoiceId);
  await remindTarget(s, grant, data);
  const { invoice } = both;
  const { t, shop } = await wordsFor(s);
  const { calendar } = await todayOf(s);
  const lines = [
    t('invoice.chat.reminder', {
      business: shop,
      number: numberIn(invoice, t.locale),
      amount: formatMoney(
        { amount: await owingOf(s, invoice), currency: currencyOf(invoice.currency) },
        t,
      ),
    }),
  ];
  const due = await dueOf(s, invoice);
  if (due) lines.push(t('invoice.chat.due', { day: formatDay(due, t.locale, 'long', calendar) }));
  if (await payWay(s)) {
    const { token } = await linkFor(s, both);
    lines.push(t('invoice.chat.pay'), payAddress(s.businessId, token));
  }
  const isSaid = await say(
    s,
    data.conversationId,
    [{ type: 'text', body: lines.join('\n') }],
    `${ORDER_KEY}remind:${key}`,
  );
  if (!isSaid) throw new AppError('invoice.no_chat');
  await note(s, 'invoice', invoice.id, 'reminded');
  return invoice.id;
}
export const payAddress = (businessId: string, token: string): string =>
  new URL(`/pay/${businessId}/${token}`, parseEnv(process.env).CRM_APP_URL).href;

async function dueOf(
  { tx }: TenantScope,
  invoice: Parameters<typeof settledOf>[0] & {
    id: string;
    planBase: bigint | null;
    dueOn: Date | null;
  },
) {
  if (invoice.planBase === null) return invoice.dueOn && dayOf(invoice.dueOn);
  const parts = await tx.instalment.findMany({
    where: { invoiceId: invoice.id, cancelledAt: null },
    orderBy: [{ dueOn: 'asc' }, { id: 'asc' }],
  });
  let money = settledOf(invoice) - invoice.planBase;
  for (const part of parts) {
    money -= part.amount;
    if (money < 0n) return dayOf(part.dueOn);
  }
  return invoice.dueOn && dayOf(invoice.dueOn);
}

export async function matchTarget(s: TenantScope, grant: Grant, data: Match): Promise<number> {
  await requireModule(s, 'invoices');
  const invoice = onlyAllowed(
    grant,
    await s.tx.invoice.findFirst({
      where: { id: data.invoiceId, kind: 'invoice', status: 'issued' },
    }),
  );
  const deposit = await s.tx.deposit.findFirst({ where: { id: data.depositId, status: 'open' } });
  if (!deposit) throw new AppError('not_found');
  return invoice.version * 10_000 + (deposit.version % 10_000);
}
export async function matchFor(s: TenantScope, { invoiceId, depositId }: Match): Promise<string> {
  const { version } = await s.tx.deposit.findFirstOrThrow({ where: { id: depositId } });
  return matchDeposit(s, { id: depositId, version, invoiceId });
}

/** Whoever was reminded is left alone for a week. */
const PAUSE = 7;
export async function overdueToRemind(s: TenantScope) {
  const { grant } = await look(s, 'agent.finance');
  const { today, zone } = await todayOf(s);
  const rows = await s.tx.$queryRaw<
    {
      id: string;
      year: number;
      number: number;
      name: string;
      contactId: string | null;
      open: bigint;
      currency: string;
      due: Date;
      reminded: Date | null;
    }[]
  >`
    select i."id"::text, i."year", i."number", i."buyer"->>'name' as "name", i."currency",
      i."contactId"::text, ${OWING}::bigint as "open", ${DUE} as "due",
      (select max(e."createdAt") from "MoneyEvent" e where e."subject" = 'invoice'
        and e."subjectId" = i."id" and e."kind" = 'reminded') as "reminded"
    from "Invoice" i
    where i."kind" = 'invoice' and i."status" = 'issued' and ${OWING} > 0
      and ${DUE} < ${today}::date and ${within(grant, 'i')}
    order by ${DUE}, i."id" limit 50`;
  const quiet = startOfDay(addDays(today, -PAUSE), zone);
  const all = [];
  for (const row of rows) {
    const chat = row.contactId ? await chatOf(s, row.contactId) : null;
    all.push({
      ...row,
      currency: currencyOf(row.currency),
      due: dayOf(row.due),
      conversationId: chat?.id ?? null,
      isRecent: row.reminded !== null && row.reminded > quiet,
    });
  }
  return all;
}
/** Deposits with an invoice that fits, for the page of the assistant. */
export async function matches(s: TenantScope) {
  const found = await deposits(s).catch((error: unknown) => {
    if (error instanceof AppError && error.code === 'access.denied') return [];
    throw error;
  });
  return found.filter((one) => one.found.length > 0);
}

/** What happened yesterday and what comes: only numbers from the tables. */
export async function summary(s: TenantScope) {
  const { grant } = await look(s, 'agent.finance');
  return numbers(s, grant);
}
async function numbers(s: TenantScope, grant: Grant) {
  const { today, zone } = await todayOf(s);
  const { currency, remindDays } = await moneySetting(s);
  const from = startOfDay(addDays(today, -1), zone);
  const until = startOfDay(today, zone);
  const soon = addDays(today, remindDays);
  const [row] = await s.tx.$queryRaw<
    { got: bigint; overdue: bigint; late: number; due: number; cheques: number }[]
  >`
    select
      (select coalesce(sum(p."amount"), 0)::bigint from "Payment" p
        left join "Invoice" v on v."id" = p."invoiceId" left join "Order" o on o."id" = p."orderId"
        where p."status" = 'verified' and p."verifiedAt" >= ${from} and p."verifiedAt" < ${until}
          and p."currency" = ${currency}
          and ((v."id" is not null and ${within(grant, 'v')})
            or (o."id" is not null and ${within(grant, 'o')}))) as "got",
      coalesce(sum(x.b) filter (where x.due < ${today}::date), 0)::bigint as "overdue",
      (count(*) filter (where x.due < ${today}::date))::int as "late",
      (count(*) filter (where x.due between ${today}::date and ${soon}::date))::int as "due",
      (select count(*)::int from "Cheque" c where c."status" in ('pending', 'deposited')
        and c."dueOn" <= ${soon}::date and ${within(grant, 'c')}) as "cheques"
    from (select ${OWING} as b, ${DUE} as due from "Invoice" i
      where i."kind" = 'invoice' and i."status" = 'issued' and ${OWING} > 0
        and ${within(grant, 'i')}) x`;
  return { ...row!, currency };
}

/** Once a day to everybody who looks after the money, and only when there is something to say. */
export async function moneyDay(s: TenantScope): Promise<void> {
  const { tx, businessId } = s;
  if (!(await modulesOn(s)).has('invoices')) return;
  const { today } = await todayOf(s);
  const { count } = await tx.businessSignal.createMany({
    data: [{ businessId, kind: 'money.day', day: dateOf(today), data: {} }],
    skipDuplicates: true,
  });
  if (count === 0) return;
  // The day after the last day to pay. A worker that was away for some days still says it.
  const late = await tx.invoice.findMany({
    where: {
      kind: 'invoice',
      status: 'issued',
      orderId: null,
      dueOn: { lt: dateOf(today), gte: dateOf(addDays(today, -7)) },
    },
  });
  for (const invoice of late)
    if (openOf(invoice) > 0n) await announce(s, 'invoice.overdue', invoice.id);
  const { t, shop } = await wordsFor(s);
  const people = await tx.membership.findMany({
    where: { status: 'active', user: { status: 'active' } },
    select: { userId: true },
    orderBy: { userId: 'asc' },
  });
  for (const { userId } of people) {
    const as = { ...s, actor: { type: 'user' as const, id: userId } };
    const access = await accessOf(as);
    if (!access || !allows(access, 'agent.finance') || !allows(access, 'payment.view')) continue;
    const found = await numbers(s, await authorize(as, 'payment.view'));
    if (found.got === 0n && found.late === 0 && found.due === 0 && found.cheques === 0) continue;
    const money = (amount: bigint) => formatMoney({ amount, currency: found.currency }, t);
    await raiseAlert(s, userId, 'money_day', {
      business: shop,
      got: money(found.got),
      overdue: money(found.overdue),
      due: localDigits(found.due, t.locale),
      cheques: localDigits(found.cheques, t.locale),
    });
  }
}
