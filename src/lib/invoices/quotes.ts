import { z } from 'zod';
import { allows, grantOf } from '@/lib/access';
import { covers, limitTo, onlyAllowed } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import { databaseNow, Prisma, type TenantScope } from '@/lib/db';
import { requireOpenCustomer } from '@/lib/plans/limits';
import { AppError } from '@/lib/errors';
import type { CurrencyCode } from '@/lib/money';
import { amount, audited, begin as beginShop, currencyOf, line, lines } from '@/lib/shop/common';
import { checkGiven, insertOrder } from '@/lib/shop/orders';
import { ruleToJson, type Rule } from '@/lib/shop/pricing';
import { quote as currentPrices } from '@/lib/shop/quote';
import { toLatinDigits } from '@/lib/text/digits';
import { addDays, type Day } from '@/lib/time';
import {
  begin,
  dateOf,
  day,
  dayOf,
  goods,
  handRule,
  historyOf,
  look,
  note,
  party,
  partyOf,
  payer,
  revision,
  todayOf,
} from './common';
import { insertDraft, priced } from './invoices';
import { moneySetting, sellerOf } from './setting';

export const QUOTE_STATES = [
  'draft',
  'sent',
  'accepted',
  'declined',
  'expired',
  'converted',
] as const;
export type QuoteState = (typeof QUOTE_STATES)[number];
/** Nobody writes "expired": it follows from the day. */
export const quoteState = (row: { status: string; validUntil: Date }, today: Day): QuoteState =>
  row.status === 'sent' && dayOf(row.validUntil) < today
    ? 'expired'
    : z.enum(QUOTE_STATES).parse(row.status);

const savedLines = z.array(
  z
    .object({
      title: z.string(),
      variantId: z.uuid().nullable(),
      unit: z.string(),
      quantity: z.int(),
      unitPrice: z.string().transform(BigInt),
      taxRate: z.int(),
      taxIncluded: z.boolean(),
    })
    .loose(),
);
type Goods = z.output<typeof goods>;
const linesToJson = (all: Goods) =>
  all.map((one) => ({ ...one, unitPrice: one.unitPrice.toString() })) as Prisma.InputJsonArray;
export const readLines = (json: unknown): Goods =>
  savedLines.parse(json).map((one) => ({
    title: one.title,
    variantId: one.variantId,
    unit: one.unit,
    quantity: one.quantity,
    unitPrice: one.unitPrice,
    taxRate: one.taxRate,
    taxIncluded: one.taxIncluded,
  }));
export const readHand = (json: unknown): Pick<Rule, 'kind' | 'value'> | null =>
  json === null
    ? null
    : z
        .object({ kind: z.enum(['percent', 'amount']), value: z.string().transform(BigInt) })
        .parse(json);

const content = z.strictObject({
  title: line(200),
  buyer: party,
  lines: goods,
  hand: handRule.default(null),
  shipping: amount.default(0n),
  validUntil: day.optional(),
  note: lines(2000).default(''),
});
const newQuote = content.extend({ contactId: z.uuid(), dealId: z.uuid().nullable().default(null) });

/** What stands in one version, and what it costs. */
async function versionOf(
  scope: TenantScope,
  contact: { branchId: string; ownerId: string },
  data: z.output<typeof content>,
  currency: CurrencyCode,
) {
  const { today } = await todayOf(scope);
  const { quoteDays } = await moneySetting(scope);
  const validUntil = data.validUntil ?? addDays(today, quoteDays);
  if (validUntil < today) throw new AppError('invoice.due_past');
  const { amounts } = priced(data.lines, data.hand, data.shipping, currency);
  if (amounts.total <= 0n) throw new AppError('invoice.nothing');
  // A lower price than the one of the shop is a discount too, however it is written down.
  const ids = data.lines.flatMap((one) => one.variantId ?? []);
  const usual = new Map(
    (
      await scope.tx.productVariant.findMany({
        where: { id: { in: ids } },
        select: { id: true, price: true, product: { select: { currency: true } } },
      })
    ).map((one) => [one.id, one]),
  );
  let worth = 0n;
  let given = amounts.discountTotal;
  for (const { variantId, unitPrice, quantity } of data.lines) {
    const known = variantId ? usual.get(variantId) : undefined;
    if (variantId && known?.product.currency !== currency) throw new AppError('shop.gone');
    const price = known && known.price > unitPrice ? known.price : unitPrice;
    worth += price * BigInt(quantity);
    given += (price - unitPrice) * BigInt(quantity);
  }
  await checkGiven(scope, contact, worth, given);
  return {
    ...amounts,
    lines: linesToJson(data.lines),
    rule: data.hand ? (ruleToJson(data.hand) as Prisma.InputJsonValue) : Prisma.DbNull,
    note: data.note,
    buyer: data.buyer,
    validUntil: dateOf(validUntil),
  };
}

/** The next number of a list that may have gaps: quotes and contracts are no tax papers. */
export async function takeNumber(scope: TenantScope, column: 'nextQuote' | 'nextContract') {
  await moneySetting(scope);
  const name = Prisma.raw(`"${column}"`);
  const [row] = await scope.tx.$queryRaw<{ number: number }[]>`
    update "MoneySetting" set ${name} = ${name} + 1, "updatedAt" = now()
    returning ${name} - 1 as "number"`;
  return row!.number;
}

export async function createQuote(scope: TenantScope, raw: z.input<typeof newQuote>) {
  const { grant, access } = await begin(scope, 'quote.edit');
  const { contactId, dealId, ...data } = newQuote.parse(raw);
  const { tx, businessId } = scope;
  const contact = await payer(scope, grant, contactId);
  await requireOpenCustomer(scope, contact.id);
  if (dealId) {
    const deals = grantOf(access, 'deal.view');
    const deal = await tx.deal.findFirst({ where: { id: dealId } });
    if (!deals || !deal || !covers(deals, deal) || deal.contactId !== contact.id)
      throw new AppError('not_found');
  }
  const { currency } = await moneySetting(scope);
  const version = await versionOf(scope, contact, data, currency);
  const row = await tx.quote.create({
    data: {
      businessId,
      dealId,
      currency,
      branchId: contact.branchId,
      ownerId: contact.ownerId,
      contactId: contact.id,
      number: await takeNumber(scope, 'nextQuote'),
      title: data.title,
      total: version.total,
      validUntil: version.validUntil,
    },
  });
  await tx.quoteVersion.create({ data: { ...version, businessId, quoteId: row.id, round: 1 } });
  await note(scope, 'quote', row.id, 'created');
  await writeAudit(scope, {
    action: 'quote.create',
    targetType: 'Quote',
    targetId: row.id,
    after: { number: row.number, amount: audited(row.total, currency) },
  });
  return { id: row.id, number: row.number };
}

async function openQuote(scope: TenantScope, raw: z.input<typeof revision>) {
  const { grant } = await begin(scope, 'quote.edit');
  const { id, version } = revision.parse(raw);
  await scope.tx.$queryRaw`select 1 as one from "Quote" where "id" = ${id}::uuid for update`;
  const row = onlyAllowed(grant, await scope.tx.quote.findFirst({ where: { id } }));
  if (row.version !== version) throw new AppError('crm.conflict');
  return row;
}
const newest = ({ tx }: TenantScope, row: { id: string; round: number }) =>
  tx.quoteVersion.findFirstOrThrow({ where: { quoteId: row.id, round: row.round } });

const edit = content.extend(revision.shape);
/** A draft changes. What the customer has received stays, and a new version comes after it. */
export async function editQuote(scope: TenantScope, raw: z.input<typeof edit>) {
  const { id, version, ...data } = edit.parse(raw);
  const row = await openQuote(scope, { id, version });
  if (row.status === 'converted') throw new AppError('quote.closed');
  const { tx, businessId } = scope;
  const next = await versionOf(scope, row, data, currencyOf(row.currency));
  const last = await newest(scope, row);
  const round = last.sentAt ? row.round + 1 : row.round;
  if (last.sentAt)
    await tx.quoteVersion.create({ data: { ...next, businessId, quoteId: id, round } });
  else
    await tx.quoteVersion.update({
      where: { id: last.id },
      data: { ...next, version: { increment: 1 } },
    });
  await tx.quote.update({
    where: { id },
    data: {
      round,
      title: data.title,
      status: 'draft',
      total: next.total,
      validUntil: next.validUntil,
      closedAt: null,
      reason: null,
      version: { increment: 1 },
    },
  });
  await note(scope, 'quote', id, 'edited', { round });
  await writeAudit(scope, {
    action: 'quote.edit',
    targetType: 'Quote',
    targetId: id,
    before: { amount: audited(row.total, row.currency) },
    after: { number: row.number, round, amount: audited(next.total, row.currency) },
  });
}

/** From now on this version does not change. Handing it over is up to the person. */
export async function sendQuote(scope: TenantScope, raw: z.input<typeof revision>) {
  const row = await openQuote(scope, raw);
  if (row.status !== 'draft') throw new AppError('quote.closed');
  const { today } = await todayOf(scope);
  if (dayOf(row.validUntil) < today) throw new AppError('invoice.due_past');
  const { tx } = scope;
  const sentAt = await databaseNow(tx);
  const last = await newest(scope, row);
  await tx.quoteVersion.update({ where: { id: last.id }, data: { sentAt } });
  await close(scope, row, 'sent', { sentAt });
}
async function close(
  scope: TenantScope,
  row: Prisma.QuoteGetPayload<object>,
  status: string,
  more: Prisma.QuoteUncheckedUpdateInput = {},
) {
  await scope.tx.quote.update({
    where: { id: row.id },
    data: { status, version: { increment: 1 }, ...more },
  });
  await note(scope, 'quote', row.id, status);
  await writeAudit(scope, {
    action: 'quote.status',
    targetType: 'Quote',
    targetId: row.id,
    before: { status: row.status },
    after: { status, number: row.number },
  });
}
const answer = z.strictObject({
  ...revision.shape,
  accepted: z.boolean(),
  reason: lines(300).default(''),
});
/** What the customer has said. */
export async function answerQuote(scope: TenantScope, raw: z.input<typeof answer>) {
  const { accepted, reason, ...which } = answer.parse(raw);
  const row = await openQuote(scope, which);
  const { today } = await todayOf(scope);
  const state = quoteState(row, today);
  if (accepted && state === 'expired') throw new AppError('quote.expired');
  if (state !== 'sent' && !(state === 'expired' && !accepted)) throw new AppError('quote.closed');
  const closedAt = await databaseNow(scope.tx);
  await close(scope, row, accepted ? 'accepted' : 'declined', {
    closedAt,
    reason: reason || null,
  });
}

const converting = z.strictObject({ ...revision.shape, to: z.enum(['invoice', 'order']) });
/** At the prices that the customer has seen, also when the goods cost something else now. */
export async function convertQuote(scope: TenantScope, raw: z.input<typeof converting>) {
  const { to, ...which } = converting.parse(raw);
  const row = await openQuote(scope, which);
  const { today } = await todayOf(scope);
  const state = quoteState(row, today);
  if (state === 'expired') throw new AppError('quote.expired');
  if (state !== 'sent' && state !== 'accepted') throw new AppError('quote.closed');
  const last = await newest(scope, row);
  const all = readLines(last.lines);
  const rule = readHand(last.rule);
  const closedAt = await databaseNow(scope.tx);
  if (to === 'invoice') {
    const { grant } = await begin(scope, 'invoice.edit');
    onlyAllowed(grant, row);
    const { id } = await insertDraft(
      scope,
      { id: row.contactId, branchId: row.branchId, ownerId: row.ownerId },
      {
        contactId: row.contactId,
        buyer: partyOf(last.buyer),
        lines: all,
        hand: rule && { kind: rule.kind, value: rule.value },
        shipping: last.shipping,
        note: last.note,
      },
      { quoteId: row.id },
    );
    await close(scope, row, 'converted', { closedAt });
    return { to, id };
  }
  const { grant } = await beginShop(scope, 'order.edit');
  onlyAllowed(grant, row);
  if (all.some((one) => one.variantId === null)) throw new AppError('quote.not_goods');
  const wanted = all.map((one) => ({ variantId: one.variantId!, quantity: one.quantity }));
  if (new Set(wanted.map((one) => one.variantId)).size !== wanted.length)
    throw new AppError('quote.not_goods');
  const now = await currentPrices(scope, wanted);
  if (now.gone.length > 0) throw new AppError('shop.gone');
  if (now.currency !== row.currency) throw new AppError('quote.not_goods');
  const { amounts, lines: costs } = priced(all, rule, last.shipping, now.currency);
  const of = new Map(all.map((one, index) => [one.variantId, costs[index]!]));
  const buyer = partyOf(last.buyer);
  const order = await insertOrder(
    scope,
    {
      channel: 'manual',
      branchId: row.branchId,
      ownerId: row.ownerId,
      contactId: row.contactId,
    },
    {
      name: buyer.name.slice(0, 120),
      phone: buyer.phone || null,
      address: buyer.address,
      postalCode: buyer.postalCode || null,
      note: '',
    },
    {
      ...now,
      ...amounts,
      rule,
      problem: null,
      lines: now.lines.map((one) => {
        const { unitPrice, taxRate, taxIncluded, discount, tax, total } = of.get(one.variantId)!;
        return { ...one, unitPrice, taxRate, taxIncluded, discount, tax, total };
      }),
    },
    true,
  );
  await close(scope, row, 'converted', { closedAt, orderId: order.id });
  return { to, id: order.id };
}

const filter = z.strictObject({
  q: z.string().max(200).default(''),
  state: z.enum(QUOTE_STATES).nullable().default(null),
  contactId: z.uuid().optional(),
  before: z.int().optional(),
  take: z.int().min(1).max(100).default(50),
});
export async function quotes(scope: TenantScope, raw: z.input<typeof filter> = {}) {
  const { grant } = await look(scope, 'quote.view');
  const { q, state, contactId, before, take } = filter.parse(raw);
  const { today } = await todayOf(scope);
  const text = toLatinDigits(q).trim();
  const isLate = { validUntil: { lt: dateOf(today) } };
  const rows = await scope.tx.quote.findMany({
    where: {
      AND: [
        limitTo(grant),
        state === 'expired'
          ? { status: 'sent', ...isLate }
          : state === 'sent'
            ? { status: 'sent', NOT: isLate }
            : state
              ? { status: state }
              : {},
        text
          ? {
              OR: [
                { title: { contains: text, mode: 'insensitive' } },
                { contact: { name: { contains: q.trim(), mode: 'insensitive' } } },
                ...(/^\d{1,9}$/.test(text) ? [{ number: Number(text) }] : []),
              ],
            }
          : {},
        contactId ? { contact: { OR: [{ id: contactId }, { mergedIntoId: contactId }] } } : {},
      ],
      ...(before ? { number: { lt: before } } : {}),
    },
    orderBy: { number: 'desc' },
    take,
    include: { contact: { select: { name: true } } },
  });
  return rows.map((row) => ({
    id: row.id,
    number: row.number,
    title: row.title,
    name: row.contact.name,
    total: row.total,
    currency: currencyOf(row.currency),
    validUntil: dayOf(row.validUntil),
    state: quoteState(row, today),
  }));
}

/** One quote. `round` shows an older version, exactly as the customer has it. */
export async function quoteById(scope: TenantScope, id: string, round?: number) {
  const { grant, access } = await look(scope, 'quote.view');
  const { tx } = scope;
  const { today, zone } = await todayOf(scope);
  const row = onlyAllowed(
    grant,
    await tx.quote.findFirst({
      where: { id: z.uuid().parse(id) },
      include: {
        contact: { select: { id: true, name: true } },
        invoices: { where: { kind: 'invoice' }, select: { id: true, year: true, number: true } },
        order: { select: { id: true, number: true } },
        versions: { orderBy: { round: 'desc' } },
      },
    }),
  );
  const shown = row.versions.find((one) => one.round === (round ?? row.round));
  if (!shown) throw new AppError('not_found');
  const all = readLines(shown.lines);
  const hand = readHand(shown.rule);
  const currency = currencyOf(row.currency);
  const costs = priced(all, hand, shown.shipping, currency).lines;
  const covered = (name: 'quote.edit' | 'invoice.edit' | 'order.edit') => {
    const found = grantOf(access, name);
    return !!found && covers(found, row);
  };
  return {
    id: row.id,
    number: row.number,
    title: row.title,
    version: row.version,
    round: row.round,
    dealId: row.dealId,
    contact: row.contact,
    ownerId: row.ownerId,
    branchId: row.branchId,
    currency,
    reason: row.reason,
    invoice: row.invoices[0] ?? null,
    order: row.order,
    state: quoteState(row, today),
    seller: await sellerOf(scope),
    shown: {
      round: shown.round,
      sentAt: shown.sentAt,
      createdAt: shown.createdAt,
      buyer: partyOf(shown.buyer),
      note: shown.note,
      validUntil: dayOf(shown.validUntil),
      hand,
      lines: all.map((one, index) => ({ ...costs[index]!, variantId: one.variantId })),
      subtotal: shown.subtotal,
      discountTotal: shown.discountTotal,
      taxTotal: shown.taxTotal,
      shipping: shown.shipping,
      total: shown.total,
    },
    versions: row.versions.map((one) => ({
      round: one.round,
      total: one.total,
      sentAt: one.sentAt,
    })),
    zone,
    events: await historyOf(scope, 'quote', row.id),
    may: {
      edit: covered('quote.edit'),
      invoice: covered('invoice.edit'),
      order: covered('order.edit'),
      openCustomer: allows(access, 'customer.view'),
    },
  };
}
export type QuoteDetails = Awaited<ReturnType<typeof quoteById>>;
