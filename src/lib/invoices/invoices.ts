import { z } from 'zod';
import { grantOf, type Action } from '@/lib/access';
import { covers, limitTo, onlyAllowed } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import { databaseNow, Prisma, type TenantScope } from '@/lib/db';
import { announce } from '@/lib/events';
import { AppError } from '@/lib/errors';
import type { CurrencyCode } from '@/lib/money';
import { amount, audited, currencyOf, line, lines } from '@/lib/shop/common';
import { priceOrder, ruleToJson, stepOf, type Rule } from '@/lib/shop/pricing';
import { toLatinDigits } from '@/lib/text/digits';
import { addDays, type Day } from '@/lib/time';
import { openOf, owedOf, partsOf, shareOf, stateOf, STATES } from './balance';
import {
  begin,
  dateOf,
  day,
  dayOf,
  goods,
  handRule,
  historyOf,
  look,
  mayBeDay,
  note,
  party,
  partyOf,
  payer,
  revision,
  todayOf,
  within,
} from './common';
import { moneySetting, sellerOf } from './setting';

export type InvoiceRow = Prisma.InvoiceGetPayload<object>;
type Goods = z.output<typeof goods>;

/** The invoice as it is, and nobody else changes it until the end of the transaction. */
export async function lockInvoice({ tx }: TenantScope, id: string): Promise<InvoiceRow> {
  await tx.$queryRaw`select 1 as one from "Invoice" where "id" = ${id}::uuid for update`;
  const row = await tx.invoice.findFirst({ where: { id } });
  if (!row) throw new AppError('not_found');
  return row;
}
/** The invoice, locked, when this person may do this with it and has seen its last state. */
export async function openInvoice(
  scope: TenantScope,
  action: Action,
  raw: z.input<typeof revision>,
) {
  const { grant, access } = await begin(scope, action);
  const { id, version } = revision.parse(raw);
  const row = onlyAllowed(grant, await lockInvoice(scope, id));
  if (row.version !== version) throw new AppError('crm.conflict');
  return { row, access };
}

/** What lines cost, with the one calculation of the program. */
export function priced(items: Goods, rule: Rule | null, shipping: bigint, currency: CurrencyCode) {
  const found = priceOrder(items, rule, shipping, currency);
  return {
    amounts: {
      subtotal: found.subtotal,
      discountTotal: found.discountTotal,
      taxTotal: found.taxTotal,
      shipping,
      total: found.total,
    },
    lines: items.map((one, position) => ({
      title: one.title,
      unit: one.unit,
      quantity: one.quantity,
      unitPrice: one.unitPrice,
      taxRate: one.taxRate,
      taxIncluded: one.taxIncluded,
      position,
      ...found.lines[position]!,
    })),
  };
}

const draft = z.strictObject({
  contactId: z.uuid(),
  buyer: party,
  lines: goods,
  hand: handRule.default(null),
  shipping: amount.default(0n),
  dueOn: day.nullable().optional(),
  note: lines(1000).default(''),
});
export type DraftInput = z.input<typeof draft>;

async function writeLines(
  { tx, businessId }: TenantScope,
  invoiceId: string,
  all: ReturnType<typeof priced>['lines'],
) {
  await tx.invoiceLine.createMany({ data: all.map((one) => ({ ...one, businessId, invoiceId })) });
}

/** A draft has no number and asks nobody for money. */
export async function createInvoice(scope: TenantScope, raw: DraftInput) {
  const { grant } = await begin(scope, 'invoice.edit');
  const data = draft.parse(raw);
  const contact = await payer(scope, grant, data.contactId);
  return insertDraft(scope, contact, data);
}

type From = { quoteId?: string; orderId?: string };
export async function insertDraft(
  scope: TenantScope,
  contact: { id: string; branchId: string; ownerId: string },
  data: z.output<typeof draft>,
  from: From = {},
) {
  const { currency } = await moneySetting(scope);
  const { amounts, lines: all } = priced(data.lines, data.hand, data.shipping, currency);
  const row = await scope.tx.invoice.create({
    data: {
      ...amounts,
      ...from,
      businessId: scope.businessId,
      kind: 'invoice',
      branchId: contact.branchId,
      ownerId: contact.ownerId,
      contactId: contact.id,
      currency,
      buyer: data.buyer,
      dueOn: data.dueOn ? dateOf(data.dueOn) : null,
      note: data.note,
      rule: (data.hand ? ruleToJson(data.hand) : undefined) as Prisma.InputJsonValue | undefined,
    },
  });
  await writeLines(scope, row.id, all);
  await created(scope, row);
  return { id: row.id, version: row.version };
}
async function created(scope: TenantScope, row: InvoiceRow) {
  await note(scope, 'invoice', row.id, 'created');
  await writeAudit(scope, {
    action: 'invoice.create',
    targetType: 'Invoice',
    targetId: row.id,
    after: { amount: audited(row.total, row.currency) },
  });
}

const edit = draft.omit({ contactId: true }).extend(revision.shape);
/** Goods and prices of an invoice that came from an order stay as the order has them. */
export async function editInvoice(scope: TenantScope, raw: z.input<typeof edit>) {
  const data = edit.parse(raw);
  const { row } = await openInvoice(scope, 'invoice.edit', { id: data.id, version: data.version });
  if (row.status !== 'draft') throw new AppError('invoice.issued');
  const { tx } = scope;
  const papers = {
    buyer: data.buyer,
    dueOn: data.dueOn ? dateOf(data.dueOn) : null,
    note: data.note,
    version: { increment: 1 },
  };
  if (row.orderId) {
    await tx.invoice.update({ where: { id: row.id }, data: papers });
  } else {
    const found = priced(data.lines, data.hand, data.shipping, currencyOf(row.currency));
    await tx.invoiceLine.deleteMany({ where: { invoiceId: row.id } });
    await writeLines(scope, row.id, found.lines);
    await tx.invoice.update({
      where: { id: row.id },
      data: {
        ...papers,
        ...found.amounts,
        rule: data.hand ? (ruleToJson(data.hand) as Prisma.InputJsonValue) : Prisma.DbNull,
      },
    });
  }
  await note(scope, 'invoice', row.id, 'edited');
  await writeAudit(scope, {
    action: 'invoice.edit',
    targetType: 'Invoice',
    targetId: row.id,
    before: { amount: audited(row.total, row.currency) },
  });
}

/** Only a draft. It never had a number, so no gap stays. */
export async function dropInvoice(scope: TenantScope, raw: z.input<typeof revision>) {
  const { row } = await openInvoice(scope, 'invoice.edit', raw);
  if (row.status !== 'draft') throw new AppError('invoice.issued');
  await scope.tx.invoiceLine.deleteMany({ where: { invoiceId: row.id } });
  await scope.tx.invoice.delete({ where: { id: row.id } });
  // Its quote can be used again.
  if (row.quoteId) {
    const { count } = await scope.tx.quote.updateMany({
      where: { id: row.quoteId, status: 'converted' },
      data: { status: 'accepted', version: { increment: 1 } },
    });
    if (count > 0) await note(scope, 'quote', row.quoteId, 'accepted');
  }
  await writeAudit(scope, {
    action: 'invoice.drop',
    targetType: 'Invoice',
    targetId: row.id,
    before: { amount: audited(row.total, row.currency) },
  });
}

const SOLD = ['confirmed', 'sent', 'delivered'];
/** The invoice of an order, with exactly its goods, prices and money. Also when it is there already. */
export async function invoiceOfOrder(scope: TenantScope, orderId: string) {
  const { grant } = await begin(scope, 'invoice.edit');
  const { tx, businessId } = scope;
  const order = onlyAllowed(
    grant,
    await tx.order.findFirst({
      where: { id: z.uuid().parse(orderId) },
      include: { lines: { orderBy: { position: 'asc' } } },
    }),
  );
  const there = await tx.invoice.findFirst({
    where: { orderId: order.id, kind: 'invoice' },
    select: { id: true, version: true },
  });
  if (there) return there;
  // Before that the goods and the price can still change.
  if (!SOLD.includes(order.status)) throw new AppError('invoice.order_open');
  const row = await tx.invoice.create({
    data: {
      businessId,
      kind: 'invoice',
      branchId: order.branchId,
      ownerId: order.ownerId,
      contactId: order.contactId,
      orderId: order.id,
      currency: order.currency,
      buyer: {
        ...party.parse({ name: order.name || '-' }),
        phone: order.phone ?? '',
        address: order.address,
        postalCode: order.postalCode ?? '',
      },
      rule: (order.rule ?? undefined) as Prisma.InputJsonValue | undefined,
      subtotal: order.subtotal,
      discountTotal: order.discountTotal,
      taxTotal: order.taxTotal,
      shipping: order.shipping,
      total: order.total,
    },
  });
  await tx.invoiceLine.createMany({
    data: order.lines.map((one) => ({
      businessId,
      invoiceId: row.id,
      position: one.position,
      title: one.title.slice(0, 300),
      quantity: one.quantity,
      unitPrice: one.unitPrice,
      discount: one.discount,
      taxRate: one.taxRate,
      taxIncluded: one.taxIncluded,
      tax: one.tax,
      total: one.total,
    })),
  });
  await created(scope, row);
  return { id: row.id, version: row.version };
}

/** The next number of a year. Whoever issues at the same time waits; a failure gives it back. */
async function nextNumber({ tx, businessId }: TenantScope, kind: string, year: number) {
  const [row] = await tx.$queryRaw<{ number: number }[]>`
    insert into "InvoiceSeries" ("businessId", "kind", "year", "next") values
      (${businessId}::uuid, ${kind}, ${year}, 2)
    on conflict ("businessId", "kind", "year")
      do update set "next" = "InvoiceSeries"."next" + 1, "updatedAt" = now()
    returning "next" - 1 as "number"`;
  return row!.number;
}

/** From a draft to a paper with a number, always with the date of today, so numbers follow the days. */
async function issueCore(scope: TenantScope, row: InvoiceRow): Promise<InvoiceRow> {
  const { tx } = scope;
  const { today, year } = await todayOf(scope);
  const { dueDays } = await moneySetting(scope);
  const isInvoice = row.kind === 'invoice';
  const dueOn = row.dueOn ?? (isInvoice ? dateOf(addDays(today, dueDays)) : null);
  if (dueOn && dayOf(dueOn) < today) throw new AppError('invoice.due_past');
  const order = row.orderId
    ? await tx.order.findFirst({
        where: { id: row.orderId },
        select: { status: true, paid: true, refunded: true },
      })
    : null;
  // A number is never given to a sale that does not happen.
  if (isInvoice && order && !SOLD.includes(order.status))
    throw new AppError('invoice.order_cancelled');
  const issued = await tx.invoice.update({
    where: { id: row.id },
    data: {
      status: 'issued',
      year,
      number: await nextNumber(scope, row.kind, year),
      seller: await sellerOf(scope),
      issuedAt: await databaseNow(tx),
      issuedOn: dateOf(today),
      dueOn,
      ...(isInvoice && order ? { paid: order.paid, refunded: order.refunded } : {}),
      version: { increment: 1 },
    },
  });
  await note(scope, 'invoice', row.id, 'issued');
  if (isInvoice) await announce(scope, 'invoice.issued', row.id);
  await writeAudit(scope, {
    action: isInvoice ? 'invoice.issue' : 'invoice.credit',
    targetType: 'Invoice',
    targetId: row.id,
    after: { number: `${year}-${issued.number}`, amount: audited(row.total, row.currency) },
  });
  return issued;
}
export async function issueInvoice(scope: TenantScope, raw: z.input<typeof revision>) {
  const { row } = await openInvoice(scope, 'invoice.edit', raw);
  if (row.status !== 'draft') throw new AppError('invoice.issued');
  if (row.total <= 0n) throw new AppError('invoice.nothing');
  const { id, year, number, version } = await issueCore(scope, row);
  return { id, year: year!, number: number!, version };
}

const crediting = z.strictObject({
  ...revision.shape,
  /** One for each time that somebody presses the button. A repeat changes nothing. */
  nonce: z.uuid(),
  reason: line(300),
  lines: z
    .array(z.strictObject({ lineId: z.uuid(), quantity: z.int().min(1).max(999_999) }))
    .max(100)
    .refine((all) => new Set(all.map(({ lineId }) => lineId)).size === all.length),
  /** Also the cost of sending. */
  shipping: z.boolean().default(false),
});
/** Takes back a part or all of an issued invoice, as a paper of its own. It moves no money. */
export async function creditInvoice(scope: TenantScope, raw: z.input<typeof crediting>) {
  const { nonce, reason, lines: wanted, shipping, ...which } = crediting.parse(raw);
  const { grant } = await begin(scope, 'invoice.edit');
  const { tx, businessId } = scope;
  const source = onlyAllowed(grant, await lockInvoice(scope, which.id));
  const same = await tx.invoice.findFirst({ where: { sourceId: source.id, key: nonce } });
  if (same) return same.id;
  if (source.version !== which.version) throw new AppError('crm.conflict');
  if (source.kind !== 'invoice' || source.status !== 'issued')
    throw new AppError('invoice.not_issued');
  const currency = currencyOf(source.currency);
  const step = stepOf(currency);
  const known = new Map(
    (await tx.invoiceLine.findMany({ where: { invoiceId: source.id } })).map((one) => [
      one.id,
      one,
    ]),
  );
  const parts = wanted.map(({ lineId, quantity }, position) => {
    const one = known.get(lineId);
    if (!one) throw new AppError('not_found');
    if (one.credited + quantity > one.quantity) throw new AppError('invoice.credit_too_much');
    const share = (value: bigint) => shareOf(value, one.quantity, one.credited, quantity, step);
    const [tax, total] = [share(one.tax), share(one.total)];
    const value = one.unitPrice * BigInt(quantity);
    return {
      position,
      sourceId: one.id,
      title: one.title,
      unit: one.unit,
      quantity,
      unitPrice: one.unitPrice,
      taxRate: one.taxRate,
      taxIncluded: one.taxIncluded,
      tax,
      total,
      // What is left over, so that the line adds up.
      discount: value + (one.taxIncluded ? 0n : tax) - total,
    };
  });
  const sent = shipping ? await freeShipping(scope, source) : 0n;
  const sum = (pick: (one: (typeof parts)[number]) => bigint) =>
    parts.reduce((all, one) => all + pick(one), 0n);
  const total = sum((one) => one.total) + sent;
  if (total <= 0n) throw new AppError('invoice.nothing');
  if (source.credited + total > source.total) throw new AppError('invoice.credit_too_much');
  const row = await tx.invoice.create({
    data: {
      businessId,
      kind: 'credit',
      sourceId: source.id,
      key: nonce,
      branchId: source.branchId,
      ownerId: source.ownerId,
      contactId: source.contactId,
      orderId: source.orderId,
      currency: source.currency,
      buyer: source.buyer as Prisma.InputJsonValue,
      reason,
      subtotal: sum((one) => one.unitPrice * BigInt(one.quantity)),
      discountTotal: sum((one) => one.discount),
      taxTotal: sum((one) => one.tax),
      shipping: sent,
      total,
    },
  });
  await tx.invoiceLine.createMany({
    data: parts.map((one) => ({ ...one, businessId, invoiceId: row.id })),
  });
  const { number, year } = await issueCore(scope, row);
  for (const { sourceId, quantity } of parts)
    await tx.invoiceLine.update({
      where: { id: sourceId },
      data: { credited: { increment: quantity }, version: { increment: 1 } },
    });
  await tx.invoice.update({
    where: { id: source.id },
    data: { credited: { increment: total }, version: { increment: 1 } },
  });
  await note(scope, 'invoice', source.id, 'credited', {
    amount: total.toString(),
    number: `${year}-${number}`,
    reason,
  });
  return row.id;
}
/** The cost of sending goes back once. */
async function freeShipping({ tx }: TenantScope, source: InvoiceRow): Promise<bigint> {
  const gone = await tx.invoice.aggregate({
    where: { sourceId: source.id, status: 'issued' },
    _sum: { shipping: true },
  });
  return (gone._sum.shipping ?? 0n) > 0n ? 0n : source.shipping;
}

const filter = z.strictObject({
  q: z.string().max(200).default(''),
  state: z
    .enum([...STATES, 'credit'])
    .nullable()
    .default(null),
  contactId: z.uuid().optional(),
  before: z.uuid().optional(),
  take: z.int().min(1).max(100).default(50),
});
/** What the columns say about the state, for a list that only the database can cut. */
const stateSql = (state: z.output<typeof filter>['state'], today: Day) => {
  const balance = BALANCE;
  const isIssued = Prisma.sql`i."kind" = 'invoice' and i."status" = 'issued'`;
  switch (state) {
    case null:
      return Prisma.sql`i."kind" = 'invoice'`;
    case 'credit':
      return Prisma.sql`i."kind" = 'credit'`;
    case 'draft':
      return Prisma.sql`i."status" = 'draft'`;
    case 'refund':
      return Prisma.sql`${isIssued} and ${balance} < 0`;
    case 'credited':
      return Prisma.sql`${isIssued} and ${balance} = 0 and i."credited" = i."total"`;
    case 'paid':
      return Prisma.sql`${isIssued} and ${balance} = 0 and i."credited" < i."total"`;
    case 'overdue':
      return Prisma.sql`${isIssued} and ${balance} > 0 and ${DUE} < ${today}::date`;
    case 'part':
      return Prisma.sql`${isIssued} and ${balance} > 0 and ${DUE} >= ${today}::date
        and i."paid" > i."refunded"`;
    case 'open':
      return Prisma.sql`${isIssued} and ${balance} > 0 and ${DUE} >= ${today}::date
        and i."paid" = i."refunded"`;
  }
};
export async function invoices(scope: TenantScope, raw: z.input<typeof filter> = {}) {
  const { grant } = await look(scope, 'invoice.view');
  const { q, state, contactId, before, take } = filter.parse(raw);
  const { tx } = scope;
  const { today } = await todayOf(scope);
  const text = toLatinDigits(q).trim();
  const [, year, number] = /^(?:(\d{4})[-/])?(\d{1,9})$/.exec(text) ?? [];
  const like = `%${q.trim().replace(/[\\%_]/g, '\\$&')}%`;
  const ids = await tx.$queryRaw<{ id: string; due: Date | null }[]>`
    select i."id"::text, ${DUE} as "due" from "Invoice" i
    where ${stateSql(state, today)} and ${within(grant, 'i')}
      and (${text} = '' or i."buyer"->>'name' ilike ${like}
        or (i."number" = ${number ? Number(number) : null}::int
          and (${year ? Number(year) : null}::int is null or i."year" = ${year ? Number(year) : null}::int)))
      and (${contactId ?? null}::uuid is null or i."contactId" = ${contactId ?? null}::uuid
        or i."contactId" in (select c."id" from "Contact" c where c."mergedIntoId" = ${contactId ?? null}::uuid))
      and (${before ?? null}::uuid is null or i."id" < ${before ?? null}::uuid)
    order by i."id" desc limit ${take}`;
  const rows = await tx.invoice.findMany({
    where: { id: { in: ids.map(({ id }) => id) } },
    orderBy: { id: 'desc' },
  });
  const due = new Map(ids.map((one) => [one.id, one.due]));
  return rows.map((row) => ({
    ...rowOf({ ...row, dueOn: due.get(row.id) ?? null }, today),
    at: row.issuedAt ?? row.createdAt,
  }));
}
const rowOf = (row: InvoiceRow, today: Day) => {
  const dueOn = mayBeDay(row.dueOn);
  return {
    id: row.id,
    kind: row.kind as 'invoice' | 'credit',
    year: row.year,
    number: row.number,
    name: partyOf(row.buyer).name,
    currency: currencyOf(row.currency),
    total: row.total,
    open: row.kind === 'invoice' && row.status === 'issued' ? openOf(row) : 0n,
    owed: row.kind === 'invoice' ? owedOf(row) : 0n,
    dueOn,
    state: row.kind === 'credit' ? ('credit' as const) : stateOf({ ...row, dueOn }, today),
  };
};

/** What customers owe altogether, for the head of the list and the daily summary. */
export async function debts(scope: TenantScope) {
  const { grant } = await look(scope, 'invoice.view');
  const { today } = await todayOf(scope);
  const [row] = await scope.tx.$queryRaw<
    { open: bigint; overdue: bigint; count: number; late: number; drafts: number }[]
  >`
    select coalesce(sum(b) filter (where b > 0), 0)::bigint as "open",
      coalesce(sum(b) filter (where b > 0 and due < ${today}::date), 0)::bigint as "overdue",
      (count(*) filter (where b > 0))::int as "count",
      (count(*) filter (where b > 0 and due < ${today}::date))::int as "late",
      (count(*) filter (where status = 'draft'))::int as "drafts"
    from (select case when i."status" = 'issued'
        then ${OWING} else 0 end as b,
        ${DUE} as due, i."status" as status
      from "Invoice" i where i."kind" = 'invoice' and ${within(grant, 'i')}) x`;
  const { currency } = await moneySetting(scope);
  return { ...row!, currency };
}

/** Everything about one invoice or credit note that this person may see. */
export async function invoiceById(scope: TenantScope, invoiceId: string) {
  const { grant, access } = await look(scope, 'invoice.view');
  const { tx } = scope;
  const { today, zone } = await todayOf(scope);
  const row = onlyAllowed(
    grant,
    await tx.invoice.findFirst({
      where: { id: z.uuid().parse(invoiceId) },
      include: {
        lines: { orderBy: { position: 'asc' } },
        source: { select: { id: true, year: true, number: true } },
        quote: { select: { id: true, number: true } },
        order: { select: { id: true, number: true, status: true, version: true } },
        credits: {
          where: { status: 'issued' },
          orderBy: { id: 'desc' },
          select: { id: true, year: true, number: true, total: true, issuedAt: true, reason: true },
        },
        instalments: { where: { cancelledAt: null }, orderBy: { dueOn: 'asc' } },
        cheques: { orderBy: { dueOn: 'asc' } },
        taxSubmissions: true,
      },
    }),
  );
  const covered = (action: Action) => {
    const found = grantOf(access, action);
    return !!found && covers(found, row);
  };
  const seesMoney = covered('payment.view');
  const where = row.orderId ? { orderId: row.orderId } : { invoiceId: row.id };
  const payments =
    seesMoney && row.kind === 'invoice'
      ? await tx.payment.findMany({
          where,
          orderBy: { id: 'desc' },
          take: 50,
          select: {
            id: true,
            provider: true,
            method: true,
            status: true,
            amount: true,
            receipt: true,
            note: true,
            reference: true,
            expiresAt: true,
            createdAt: true,
            verifiedAt: true,
          },
        })
      : [];
  const refunds =
    seesMoney && row.kind === 'invoice'
      ? await tx.refund.findMany({ where, orderBy: { id: 'desc' }, take: 50 })
      : [];
  const back = row.orderId
    ? await tx.orderReturn.aggregate({ where: { orderId: row.orderId }, _sum: { amount: true } })
    : null;
  const { instalments, cheques, taxSubmissions, seller, buyer, ...rest } = row;
  const plan = partsOf(
    instalments.map(({ id, amount, dueOn }) => ({ id, amount, dueOn: dayOf(dueOn) })),
    settledOf(row) - (row.planBase ?? 0n),
    today,
  );
  const dueOn = mayBeDay(row.dueOn);
  const nextDue = plan.find((part) => part.left > 0n)?.dueOn ?? dueOn;
  return {
    ...rest,
    kind: row.kind as 'invoice' | 'credit',
    currency: currencyOf(row.currency),
    buyer: partyOf(buyer),
    seller: seller ? partyOf(seller) : await sellerOf(scope),
    issuedOn: mayBeDay(row.issuedOn),
    dueOn,
    today,
    zone,
    nextDue,
    state: row.kind === 'credit' ? ('credit' as const) : stateOf({ ...row, dueOn: nextDue }, today),
    open: row.kind === 'invoice' && row.status === 'issued' ? openOf(row) : 0n,
    owed: row.kind === 'invoice' ? owedOf(row) : 0n,
    /** Goods of the order came back, and no credit note says so yet. */
    isUncredited: row.kind === 'invoice' && (back?._sum.amount ?? 0n) > row.credited,
    instalments: plan,
    cheques: seesMoney ? cheques.map((one) => ({ ...one, dueOn: dayOf(one.dueOn) })) : [],
    tax: taxSubmissions[0] ?? null,
    payments,
    refunds,
    events: await historyOf(scope, 'invoice', row.id),
    may: {
      edit: covered('invoice.edit'),
      pay: covered('payment.record'),
      refund: covered('payment.refund'),
      link: covered('payment.link'),
      seesMoney,
    },
  };
}
export type InvoiceDetails = Awaited<ReturnType<typeof invoiceById>>;

/** Everything that no longer has to be paid: money that came in, and what was credited. */
export const settledOf = ({
  paid,
  refunded,
  credited,
}: Pick<InvoiceRow, 'paid' | 'refunded' | 'credited'>): bigint => paid - refunded + credited;

/**
 * The day until which something has to be paid: the first instalment that the money does not reach
 * yet, or the day on the invoice. The table is called i.
 */
export const DUE = Prisma.sql`case when i."planBase" is null then i."dueOn" else coalesce((
  select min(p."dueOn") from (select "dueOn",
      sum("amount") over (order by "dueOn", "id") as "upto"
    from "Instalment" where "invoiceId" = i."id" and "cancelledAt" is null) p
  where p."upto" > i."paid" - i."refunded" + i."credited" - i."planBase"), i."dueOn") end`;
export const BALANCE = Prisma.sql`(i."total" - i."credited" - (i."paid" - i."refunded"))`;

/**
 * What the customer really still owes. Goods of an order that came back, or an order that was
 * cancelled, may not have their credit note yet: nobody is asked for that money.
 */
export const OWING = Prisma.sql`(case when i."orderId" is null then ${BALANCE} else coalesce((
  select case when o."status" = 'cancelled' then 0 else least(${BALANCE},
      o."total" - (o."paid" - o."refunded") - coalesce((select sum(r."amount") from "OrderReturn" r
        where r."orderId" = o."id"), 0)) end
    from "Order" o where o."id" = i."orderId"), 0) end)`;

/** The customers that an invoice, a quote or a cheque can be written for: only names. */
export async function payers(scope: TenantScope, action: Action, q: string) {
  const { grant } = await look(scope, action);
  const text = q.trim().slice(0, 200);
  return scope.tx.contact.findMany({
    where: {
      AND: [limitTo(grant), text ? { name: { contains: text, mode: 'insensitive' as const } } : {}],
      deletedAt: null,
      mergedIntoId: null,
    },
    orderBy: { id: 'desc' },
    take: 20,
    select: { id: true, name: true },
  });
}
