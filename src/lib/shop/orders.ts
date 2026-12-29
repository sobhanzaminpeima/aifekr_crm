import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { allows, authorize, grantOf } from '@/lib/access';
import { limitTo, onlyAllowed } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import { customerForWork } from '@/lib/crm/sales';
import { databaseNow, type Prisma, type TenantScope } from '@/lib/db';
import { requireOpenCustomer } from '@/lib/plans/limits';
import { announce } from '@/lib/events';
import { AppError } from '@/lib/errors';
import type { CurrencyCode } from '@/lib/money';
import { enqueue } from '@/lib/outbox';
import { parsePhone } from '@/lib/phone';
import {
  amount,
  audited,
  begin,
  code,
  currencyOf,
  line,
  lines,
  look,
  mayBeLine,
  price,
} from './common';
import { giveUseBack, takeUse } from './discounts';
import { tellBuyer } from './notices';
import { discountOf, ruleToJson, type Rule } from './pricing';
import { carrierName } from './carrier';
import { dispatch, pack, progressParcel } from './parcels';
import { freightInput, routeOf } from './shipping';
import { quote, type Quote, type Wanted } from './quote';
import { findWarehouse } from './branches';
import { shopSetting } from './setting';
import {
  byVariant,
  holdRecordedSale,
  holdStock,
  moveStock,
  releaseStock,
  sellStock,
} from './stock';

/**
 * The way of an order. `waiting` holds the pieces until it is paid or confirmed, `confirmed` has sold
 * them. What was sent comes back only as a return.
 */
export const STATUSES = [
  'draft',
  'waiting',
  'confirmed',
  'sent',
  'delivered',
  'cancelled',
] as const;
export type OrderStatus = (typeof STATUSES)[number];
export const CHANNELS = ['manual', 'telegram', 'agent', 'store', 'pos'] as const;
export type OrderChannel = (typeof CHANNELS)[number];
export const EXPIRE_TOPIC = 'order.expire';

export type Row = Prisma.OrderGetPayload<object>;
export const statusOf = (row: { status: string }): OrderStatus =>
  z.enum(STATUSES).parse(row.status);

const phone = z
  .string()
  .max(64)
  .transform((text, context) => {
    if (!text.trim()) return null;
    const read = parsePhone(text);
    if (read.ok) return read.e164;
    context.addIssue({ code: 'custom', message: 'phone' });
    return z.NEVER;
  });
export const delivery = z.strictObject({
  name: mayBeLine(120).default(''),
  phone: phone.nullable().default(null),
  address: lines(500).default(''),
  postalCode: z
    .string()
    .max(40)
    .transform((text) => text.replace(/[\s-]/g, ''))
    .pipe(z.string().regex(/^[\dA-Za-z]{0,12}$/))
    .transform((text) => text || null)
    .nullable()
    .default(null),
  note: lines(500).default(''),
});
export type Delivery = z.output<typeof delivery>;

/** Without letters and digits that people mix up when they read it aloud. */
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const newTrackingCode = () =>
  Array.from({ length: 9 }, () => LETTERS[randomInt(LETTERS.length)]).join('');

export async function addEvent(
  { tx, businessId, actor }: TenantScope,
  orderId: string,
  kind: string,
  data: Prisma.InputJsonObject = {},
): Promise<void> {
  await tx.orderEvent.createMany({
    data: [{ businessId, orderId, kind, data, actorType: actor.type, actorId: actor.id }],
  });
}

/** The order as it is, and nobody else changes it until the end of the transaction. */
export async function lockOrder({ tx }: TenantScope, id: string): Promise<Row> {
  await tx.$queryRaw`select 1 as one from "Order" where "id" = ${id}::uuid for update`;
  const row = await tx.order.findFirst({ where: { id } });
  if (!row) throw new AppError('not_found');
  return row;
}

const amountsOf = (found: Quote) => ({
  subtotal: found.subtotal,
  discountTotal: found.discountTotal,
  taxTotal: found.taxTotal,
  delivery: found.delivery,
  zoneId: found.zoneId,
  shipping: found.shipping,
  total: found.total,
  discountId: found.rule?.id ?? null,
  rule: (found.rule && {
    ...ruleToJson(found.rule),
    id: found.rule.id ?? null,
    title: found.rule.title ?? null,
    code: found.rule.code ?? null,
  }) as Prisma.InputJsonValue,
});
const linesOf = (businessId: string, orderId: string, found: Quote) =>
  found.lines.map((one, position) => ({
    businessId,
    orderId,
    position,
    variantId: one.variantId,
    title: one.title,
    sku: one.sku,
    quantity: one.quantity,
    unitPrice: one.unitPrice,
    discount: one.discount,
    taxRate: one.taxRate,
    taxIncluded: one.taxIncluded,
    tax: one.tax,
    total: one.total,
  }));

const savedRule = z
  .object({
    kind: z.enum(['percent', 'amount']),
    value: z.string(),
    most: z.string().nullable(),
    minOrder: z.string().nullable(),
    id: z.string().nullable(),
    title: z.string().nullable(),
    code: z.string().nullable(),
  })
  .nullable();
export function readRule(json: unknown) {
  const found = savedRule.parse(json ?? null);
  return (
    found && {
      ...found,
      value: BigInt(found.value),
      most: found.most === null ? null : BigInt(found.most),
      minOrder: found.minOrder === null ? null : BigInt(found.minOrder),
    }
  );
}

type Source = {
  channel: OrderChannel;
  shiftId?: string;
  saleKey?: string;
  branchId: string;
  ownerId: string;
  contactId: string | null;
  conversationId?: string | null;
};
/** Writes a draft. Whoever calls it has looked at the rights. */
export async function insertOrder(
  scope: TenantScope,
  source: Source,
  to: Delivery,
  found: Quote,
  /** The customer has said yes to these prices in a quote. */
  pricesAgreed = false,
): Promise<Row> {
  const { tx, businessId } = scope;
  if (found.gone.length > 0) throw new AppError('shop.gone');
  if (found.lines.length === 0) throw new AppError('shop.empty');
  await shopSetting(scope);
  const [next] = await tx.$queryRaw<{ number: number }[]>`
    update "ShopSetting" set "nextNumber" = "nextNumber" + 1, "updatedAt" = now()
    returning "nextNumber" - 1 as "number"`;
  const row = await tx.order.create({
    data: {
      ...source,
      ...to,
      ...amountsOf(found),
      businessId,
      number: next!.number,
      pricesAgreed,
      trackingCode: newTrackingCode(),
      status: 'draft',
      currency: found.currency,
    },
  });
  await tx.orderLine.createMany({ data: linesOf(businessId, row.id, found) });
  await addEvent(scope, row.id, 'created', { channel: source.channel });
  await writeAudit(scope, {
    action: 'order.create',
    targetType: 'Order',
    targetId: row.id,
    after: {
      number: row.number,
      amount: audited(row.total, row.currency),
      channel: source.channel,
    },
  });
  return row;
}

/**
 * From a draft to an order that holds its pieces. With `minutes` it ends by itself; without, a person
 * decides. The caller holds the order.
 */
export async function placeCore(
  scope: TenantScope,
  order: Row,
  minutes: number | null,
): Promise<Row> {
  const { tx } = scope;
  if (order.status !== 'draft') throw new AppError('crm.conflict');
  const found = await tx.orderLine.findMany({
    where: { orderId: order.id },
    select: {
      id: true,
      variantId: true,
      quantity: true,
      variant: { select: { product: { select: { trackStock: true } } } },
    },
  });
  if (found.length === 0) throw new AppError('shop.empty');
  if (order.discountId) await takeUse(scope, order.discountId);
  const wanted = found
    .filter(({ variant }) => variant.product.trackStock)
    .map(({ id: lineId, variantId, quantity }) => ({ lineId, variantId, quantity }));
  if (wanted.length) {
    const warehouse = await findWarehouse(scope, order.branchId);
    if (!warehouse) throw new AppError('shop.sold_out');
    if (order.channel === 'pos' && order.saleKey?.startsWith('offline:'))
      await holdRecordedSale(scope, warehouse.id, order.id, wanted);
    else await holdStock(scope, warehouse.id, wanted);
  }
  const holdUntil =
    minutes === null ? null : new Date((await databaseNow(tx)).getTime() + minutes * 60_000);
  const row = await tx.order.update({
    where: { id: order.id },
    data: { status: 'waiting', holdUntil, version: { increment: 1 } },
  });
  if (holdUntil)
    await enqueue(
      scope,
      {
        topic: EXPIRE_TOPIC,
        payload: { id: order.id },
        idempotencyKey: `${order.id}:${holdUntil.toISOString()}`,
      },
      holdUntil,
    );
  await addEvent(scope, order.id, 'placed');
  await announce(scope, 'order.placed', order.id);
  return row;
}

/** What is still to be paid, when goods for this much came back. */
export const openOf = (order: Pick<Row, 'total' | 'paid' | 'refunded'>, returned = 0n) => {
  const open = order.total - returned - keptOf(order);
  return open > 0n ? open : 0n;
};
/** What the shop still has of the money of an order. */
export const keptOf = ({ paid, refunded }: Pick<Row, 'paid' | 'refunded'>) => paid - refunded;

/** Paid, or agreed without payment: the pieces are sold. The caller holds the order. */
export async function confirmCore(scope: TenantScope, order: Row, isPaid: boolean): Promise<Row> {
  if (order.status !== 'waiting') throw new AppError('crm.conflict');
  await sellStock(scope, order.id);
  const row = await scope.tx.order.update({
    where: { id: order.id },
    data: {
      status: 'confirmed',
      holdUntil: null,
      confirmedAt: await databaseNow(scope.tx),
      version: { increment: 1 },
    },
  });
  await addEvent(scope, order.id, 'confirmed', { isPaid });
  await writeAudit(scope, {
    action: 'order.confirm',
    targetType: 'Order',
    targetId: order.id,
    after: { number: order.number, isPaid },
  });
  return row;
}

/** Every piece goes back once: promised ones are free again, sold ones return at their cost. */
export async function cancelCore(scope: TenantScope, order: Row, reason: string): Promise<Row> {
  const { tx } = scope;
  if (!['draft', 'waiting', 'confirmed'].includes(order.status)) throw new AppError('crm.conflict');
  if (order.status !== 'draft' && order.discountId) await giveUseBack(scope, order.discountId);
  if (order.status === 'waiting') await releaseStock(scope, order.id);
  if (order.status === 'confirmed') {
    const sold = await tx.stockHold.findMany({
      where: { state: 'taken', line: { orderId: order.id } },
      select: {
        warehouseId: true,
        variantId: true,
        quantity: true,
        line: { select: { id: true, unitCost: true } },
      },
    });
    for (const { line, ...hold } of byVariant(sold))
      await moveStock(scope, {
        ...hold,
        kind: 'cancel',
        unitCost: line.unitCost ?? undefined,
        key: `cancel:${order.id}:${line.id}`,
        orderId: order.id,
      });
  }
  const row = await tx.order.update({
    where: { id: order.id },
    data: {
      status: 'cancelled',
      holdUntil: null,
      cancelledAt: await databaseNow(tx),
      cancelReason: reason,
      version: { increment: 1 },
    },
  });
  if (order.status === 'confirmed') await progressParcel(scope, order, 'cancelled');
  await addEvent(scope, order.id, 'cancelled', { reason });
  await writeAudit(scope, {
    action: 'order.cancel',
    targetType: 'Order',
    targetId: order.id,
    before: { status: order.status },
    after: { number: order.number, reason },
  });
  return row;
}

/** The reasons that the program gives itself. Everything else is the text of a person. */
export const EXPIRED = 'expired';

/** The time is over and nobody has paid. Nothing happens when that is not so, or not any more. */
export async function expireOrder(scope: TenantScope, id: string): Promise<boolean> {
  const { tx } = scope;
  const [due] = await tx.$queryRaw<{ id: string }[]>`
    select "id"::text from "Order" where "id" = ${id}::uuid and "status" = 'waiting'
      and "holdUntil" <= now() and "paid" = "refunded" for update`;
  if (!due) return false;
  const row = await cancelCore(scope, await lockOrder(scope, id), EXPIRED);
  await tellBuyer(scope, row, 'expired');
  return true;
}

/**
 * Pieces whose time is over are free also while the worker stands still. Called before pieces are
 * promised; orders that somebody works on at this moment are left alone.
 */
export async function sweepExpired(
  scope: TenantScope,
  variantIds: readonly string[],
): Promise<number> {
  const rows = await scope.tx.$queryRaw<{ id: string }[]>`
    select o."id"::text from "Order" o
    where o."status" = 'waiting' and o."holdUntil" <= now() and o."paid" = o."refunded"
      and exists (select from "OrderLine" l where l."businessId" = o."businessId"
        and l."orderId" = o."id" and l."variantId" = any(${[...variantIds]}::uuid[]))
    order by o."id" limit 20 for update of o skip locked`;
  let count = 0;
  for (const { id } of rows) if (await expireOrder(scope, id)) count++;
  return count;
}

const wanted = z
  .array(z.strictObject({ variantId: z.uuid(), quantity: z.int().min(1).max(999) }))
  .min(1)
  .max(100);
const hand = z
  .strictObject({ kind: z.enum(['percent', 'amount']), value: z.bigint().positive() })
  .nullable();
const newOrder = z.strictObject({
  contactId: z.uuid(),
  lines: wanted,
  delivery: delivery.optional(),
  code: code(24).nullable().default(null),
  hand: hand.default(null),
  branchId: z.uuid().optional(),
  shipping: freightInput.optional(),
  /** Straight away an order that holds its pieces, not only a draft. */
  place: z.boolean().default(false),
  /** What the person saw. Something else is told first. */
  total: amount.optional(),
});

/** May this person give that much? Above the limit of the shop it needs its own right. */
async function checkHand(
  scope: TenantScope,
  record: { branchId: string; ownerId: string },
  rule: z.output<typeof hand>,
  goods: bigint,
  currency: CurrencyCode,
) {
  if (!rule) return;
  if (rule.kind === 'percent' ? rule.value > 10_000n : price(rule.value, currency) <= 0n)
    throw new AppError('shop.invalid');
  await checkGiven(scope, record, goods, discountOf(goods, rule, currency));
}
/** May this person give away this much of what the goods cost? */
export async function checkGiven(
  scope: TenantScope,
  record: { branchId: string; ownerId: string },
  goods: bigint,
  given: bigint,
) {
  if (given <= 0n) return;
  onlyAllowed(await authorize(scope, 'discount.give'), record);
  const { handLimit } = await shopSetting(scope);
  if (given * 10_000n > goods * BigInt(handLimit))
    onlyAllowed(await authorize(scope, 'discount.above_limit'), record);
}

const checkQuote = (found: Quote) => {
  if (found.gone.length > 0) throw new AppError('shop.gone');
  if (found.problem) throw new AppError(`shop.code_${found.problem}`);
};

/** An order that a colleague writes for a customer. */
export async function createOrder(scope: TenantScope, raw: z.input<typeof newOrder>) {
  const { grant } = await begin(scope, 'order.edit');
  const data = newOrder.parse(raw);
  const contact = onlyAllowed(grant, await customerForWork(scope, data.contactId));
  if (data.branchId && data.branchId !== contact.branchId) throw new AppError('crm.conflict');
  await requireOpenCustomer(scope, contact.id);
  return writeOrder(scope, contact, 'manual', data);
}

/** Also for the draft of an agent, after its own checks. */
export async function writeOrder(
  scope: TenantScope,
  contact: { id: string; branchId: string; ownerId: string },
  channel: OrderChannel,
  data: Pick<z.output<typeof newOrder>, 'lines' | 'code' | 'hand' | 'place'> &
    Partial<z.output<typeof newOrder>> & { note?: string },
) {
  if (data.place)
    await sweepExpired(
      scope,
      data.lines.map((one) => one.variantId),
    );
  const found = await quote(scope, data.lines, { ...data, branchId: contact.branchId });
  checkQuote(found);
  await checkHand(scope, contact, data.hand, found.subtotal, found.currency);
  if (data.total !== undefined && data.total !== found.total)
    throw new AppError('shop.price_changed');
  const usual = await usualDelivery(scope, contact.id);
  // Without a name on it, a parcel is for the customer.
  const to = data.delivery
    ? { ...data.delivery, name: data.delivery.name || usual.name }
    : { ...usual, note: data.note ?? '' };
  const { id: contactId, branchId, ownerId } = contact;
  const row = await insertOrder(scope, { channel, contactId, branchId, ownerId }, to, found);
  const placed = data.place ? await placeCore(scope, row, null) : row;
  return { id: placed.id, number: placed.number, version: placed.version };
}

/**
 * Where the last order of this customer went, or the name and the phone of the customer. An order from
 * a chat counts only when the chat is theirs: anybody can type the phone number of somebody else.
 */
async function usualDelivery(scope: TenantScope, contactId: string): Promise<Delivery> {
  const { tx } = scope;
  const last = await tx.order.findFirst({
    where: {
      contactId,
      address: { not: '' },
      status: { not: 'cancelled' },
      OR: [
        { conversationId: null },
        { conversation: { contact: { OR: [{ id: contactId }, { mergedIntoId: contactId }] } } },
      ],
    },
    orderBy: { number: 'desc' },
    select: { name: true, phone: true, address: true, postalCode: true },
  });
  if (last) return { ...last, note: '' };
  const contact = await tx.contact.findFirst({
    where: { id: contactId },
    select: {
      name: true,
      identities: {
        where: { channel: 'phone', deletedAt: null },
        take: 1,
        select: { value: true },
      },
    },
  });
  return {
    name: contact?.name.slice(0, 120) ?? '',
    phone: contact?.identities[0]?.value ?? null,
    address: '',
    postalCode: null,
    note: '',
  };
}

const revision = z.strictObject({ id: z.uuid(), version: z.int().positive() });
/** The order, locked, when this person may do this with it and has seen its last state. */
async function openOrder(
  scope: TenantScope,
  action: Parameters<typeof begin>[1],
  raw: z.input<typeof revision>,
) {
  const { grant, access } = await begin(scope, action);
  const { id, version } = revision.parse(raw);
  const order = onlyAllowed(grant, await lockOrder(scope, id));
  if (order.version !== version) throw new AppError('crm.conflict');
  return { order, access };
}

const draftChange = z.strictObject({
  ...revision.shape,
  lines: wanted.optional(),
  code: code(24).nullable().optional(),
  hand: hand.optional(),
  branchId: z.uuid().optional(),
  shipping: freightInput.optional(),
});
/** The goods and the discount change only in a draft. Later the pieces are promised or sold. */
export async function editDraft(scope: TenantScope, raw: z.input<typeof draftChange>) {
  const data = draftChange.parse(raw);
  const { order } = await openOrder(scope, 'order.edit', { id: data.id, version: data.version });
  if (order.status !== 'draft') throw new AppError('shop.not_draft');
  const { tx, businessId } = scope;
  const now = await currentLines(scope, order.id);
  const old = readRule(order.rule);
  const code = data.code !== undefined ? data.code : (old?.code ?? null);
  const byHand =
    data.hand !== undefined ? data.hand : data.code || !old || old.id ? null : handOf(old);
  if (data.branchId && data.branchId !== order.branchId) throw new AppError('crm.conflict');
  const choice = routeOf(order);
  const found = await quote(scope, data.lines ?? now, {
    branchId: order.branchId,
    code,
    hand: byHand,
    shipping:
      data.shipping ??
      (choice !== 'shipping' ? { route: choice } : data.lines ? undefined : order.shipping),
  });
  checkQuote(found);
  await checkHand(scope, order, byHand, found.subtotal, found.currency);
  await tx.orderLine.deleteMany({ where: { orderId: order.id } });
  await tx.orderLine.createMany({ data: linesOf(businessId, order.id, found) });
  await tx.order.update({
    where: { id: order.id },
    // Changed by hand, it is an order like every other: at the prices of today.
    data: { ...amountsOf(found), pricesAgreed: false, version: { increment: 1 } },
  });
  await addEvent(scope, order.id, 'edited');
  await writeAudit(scope, {
    action: 'order.edit',
    targetType: 'Order',
    targetId: order.id,
    before: { amount: audited(order.total, order.currency) },
    after: { number: order.number, amount: audited(found.total, found.currency) },
  });
}
const handOf = ({ kind, value }: Rule) => ({ kind, value });
const currentLines = ({ tx }: TenantScope, orderId: string): Promise<Wanted[]> =>
  tx.orderLine.findMany({
    where: { orderId },
    orderBy: { position: 'asc' },
    select: { variantId: true, quantity: true },
  });

const detailChange = z.strictObject({ ...revision.shape, delivery });
/** Name, address and note, until it is sent. */
export async function editDelivery(scope: TenantScope, raw: z.input<typeof detailChange>) {
  const { delivery: to, ...which } = detailChange.parse(raw);
  const { order } = await openOrder(scope, 'order.edit', which);
  if (!['draft', 'waiting', 'confirmed'].includes(order.status))
    throw new AppError('shop.already_sent');
  await scope.tx.order.update({
    where: { id: order.id },
    data: { ...to, version: { increment: 1 } },
  });
  await addEvent(scope, order.id, 'edited');
  await writeAudit(scope, {
    action: 'order.edit',
    targetType: 'Order',
    targetId: order.id,
    after: { number: order.number, delivery: true },
  });
}

/**
 * Makes a draft an order. A price that has changed since the draft was written is saved in it and
 * told to the person, who then decides again.
 */
export async function placeOrder(
  scope: TenantScope,
  raw: z.input<typeof revision>,
): Promise<{ changed: boolean }> {
  const { order } = await openOrder(scope, 'order.edit', raw);
  if (order.status !== 'draft') throw new AppError('crm.conflict');
  const { tx, businessId } = scope;
  const now = await currentLines(scope, order.id);
  await sweepExpired(
    scope,
    now.map((one) => one.variantId),
  );
  const old = readRule(order.rule);
  const found = order.pricesAgreed
    ? null
    : await quote(scope, now, {
        branchId: order.branchId,
        code: old?.code ?? null,
        hand: old && !old.id ? handOf(old) : null,
        shipping: routeOf(order) === 'shipping' ? order.shipping : { route: routeOf(order) },
      });
  const { gone } = found ?? (await quote(scope, now, { branchId: order.branchId }));
  if (gone.length > 0) throw new AppError('shop.gone');
  // What a customer has accepted in a quote stays, whatever the goods cost today.
  // A price increase can make shipping free while leaving the total unchanged.
  if (
    found &&
    (found.total !== order.total ||
      found.shipping !== order.shipping ||
      found.rule?.id !== (old?.id ?? undefined))
  ) {
    await tx.orderLine.deleteMany({ where: { orderId: order.id } });
    await tx.orderLine.createMany({ data: linesOf(businessId, order.id, found) });
    await tx.order.update({
      where: { id: order.id },
      data: { ...amountsOf(found), version: { increment: 1 } },
    });
    await addEvent(scope, order.id, 'edited');
    return { changed: true };
  }
  await placeCore(scope, order, null);
  await writeAudit(scope, {
    action: 'order.place',
    targetType: 'Order',
    targetId: order.id,
    after: { number: order.number, amount: audited(order.total, order.currency) },
  });
  return { changed: false };
}

/** Without payment, for example when the customer pays at the door. */
export async function confirmOrder(scope: TenantScope, raw: z.input<typeof revision>) {
  const { order } = await openOrder(scope, 'order.edit', raw);
  await tellBuyer(scope, await confirmCore(scope, order, false), 'confirmed');
}

const sending = z.strictObject({
  ...revision.shape,
  shipmentCode: code(40).nullable().default(null),
});
const preparing = sending.extend({ carrier: carrierName });
export async function prepareParcel(scope: TenantScope, raw: z.input<typeof preparing>) {
  const { shipmentCode, carrier, ...which } = preparing.parse(raw);
  const { order } = await openOrder(scope, 'order.edit', which);
  const parcel = await pack(scope, order, carrier, shipmentCode);
  return parcel.id;
}

/** Mark the last leg without sending a second dispatch notification. */
export async function outForDelivery(scope: TenantScope, raw: z.input<typeof revision>) {
  const { order } = await openOrder(scope, 'order.edit', raw);
  if (order.status !== 'sent') throw new AppError('crm.conflict');
  await progressParcel(scope, order, 'out_for_delivery');
  await scope.tx.order.update({ where: { id: order.id }, data: { version: { increment: 1 } } });
}

export async function sendOrder(scope: TenantScope, raw: z.input<typeof sending>) {
  const { shipmentCode: typed, ...which } = sending.parse(raw);
  const { order } = await openOrder(scope, 'order.edit', which);
  if (order.status !== 'confirmed' || order.delivery === 'pickup')
    throw new AppError('crm.conflict');
  const shipmentCode = await dispatch(scope, order, typed);
  const row = await scope.tx.order.update({
    where: { id: order.id },
    data: {
      status: 'sent',
      sentAt: await databaseNow(scope.tx),
      shipmentCode,
      version: { increment: 1 },
    },
  });
  await addEvent(scope, order.id, 'sent', { shipmentCode });
  await writeAudit(scope, {
    action: 'order.send',
    targetType: 'Order',
    targetId: order.id,
    after: { number: order.number },
  });
  await tellBuyer(scope, row, 'sent');
}
export async function deliverOrder(scope: TenantScope, raw: z.input<typeof revision>) {
  const { order } = await openOrder(scope, 'order.edit', raw);
  return deliverCore(scope, order);
}
/** The caller holds the order and has checked the right to hand it over. */
export async function deliverCore(scope: TenantScope, order: Row) {
  const pickup = order.delivery === 'pickup';
  if (order.status !== (pickup ? 'confirmed' : 'sent')) throw new AppError('crm.conflict');
  if (!pickup) await progressParcel(scope, order, 'delivered');
  await scope.tx.order.update({
    where: { id: order.id },
    data: {
      status: 'delivered',
      deliveredAt: await databaseNow(scope.tx),
      version: { increment: 1 },
    },
  });
  await addEvent(scope, order.id, 'delivered');
  await writeAudit(scope, {
    action: 'order.deliver',
    targetType: 'Order',
    targetId: order.id,
    after: { number: order.number },
  });
}

const cancelling = z.strictObject({ ...revision.shape, reason: line(200) });
/** A draft may be thrown away by whoever may write it. Everything later needs its own right. */
export async function cancelOrder(scope: TenantScope, raw: z.input<typeof cancelling>) {
  const { reason, ...which } = cancelling.parse(raw);
  const { order, access } = await openOrder(scope, 'order.edit', which);
  if (order.status !== 'draft') {
    const grant = grantOf(access, 'order.cancel');
    if (!grant) throw new AppError('access.denied');
    onlyAllowed(grant, order);
  }
  const row = await cancelCore(scope, order, reason);
  if (order.status !== 'draft') await tellBuyer(scope, row, 'cancelled');
}

/** The same goods and address again, as a new draft at the prices of today. */
export async function copyOrder(scope: TenantScope, orderId: string) {
  const { grant } = await begin(scope, 'order.edit');
  const order = onlyAllowed(
    grant,
    await scope.tx.order.findFirst({ where: { id: z.uuid().parse(orderId) } }),
  );
  if (!order.contactId) throw new AppError('not_found');
  // The customer may have been joined with another one since.
  const now = await scope.tx.contact.findFirst({
    where: { id: order.contactId },
    select: { id: true, mergedIntoId: true },
  });
  const contact = onlyAllowed(
    grant,
    await customerForWork(scope, now?.mergedIntoId ?? order.contactId),
  );
  const all = await currentLines(scope, order.id);
  const found = await quote(scope, all, { branchId: contact.branchId });
  const gone = new Set(found.gone);
  const left = all.filter(({ variantId }) => !gone.has(variantId));
  if (left.length === 0) throw new AppError('shop.gone');
  const { name, phone, address, postalCode, note } = order;
  return writeOrder(scope, contact, 'manual', {
    lines: left,
    shipping: { route: routeOf(order) },
    code: null,
    hand: null,
    place: false,
    delivery: { name, phone, address, postalCode, note },
  });
}

const chat = {
  select: { contact: { select: { id: true, mergedIntoId: true } } },
} as const;
/** The customer was only found by a phone number that somebody typed into a chat. */
const isGuess = (order: {
  contactId: string | null;
  conversation: { contact: { id: string; mergedIntoId: string | null } | null } | null;
}): boolean => {
  if (!order.contactId || !order.conversation) return false;
  const own = order.conversation.contact;
  return own?.id !== order.contactId && own?.mergedIntoId !== order.contactId;
};
const covers = (
  grant: ReturnType<typeof grantOf>,
  record: { branchId: string; ownerId: string },
): boolean =>
  !!grant &&
  (grant.branches === 'all' || grant.branches.includes(record.branchId)) &&
  (grant.owner === null || grant.owner === record.ownerId);
/** What has to go back to the buyer: too much was paid, goods came back, or the order is off. */
const owedOf = (
  order: Pick<Row, 'status' | 'total' | 'paid' | 'refunded'>,
  returned: bigint,
): bigint => {
  const owed = keptOf(order) - (order.status === 'cancelled' ? 0n : order.total - returned);
  return owed > 0n ? owed : 0n;
};

const filter = z.strictObject({
  q: z.string().max(200).default(''),
  status: z
    .enum([...STATUSES, 'refund'])
    .nullable()
    .default(null),
  channel: z.enum(CHANNELS).nullable().default(null),
  contactId: z.uuid().optional(),
  before: z.int().positive().optional(),
  take: z.int().min(1).max(50).default(50),
});
/** One list for all channels, the newest first. */
export async function orders(scope: TenantScope, raw: z.input<typeof filter> = {}) {
  const { grant, access } = await look(scope, 'order.view');
  const { q, status, channel, contactId, before, take } = filter.parse(raw);
  const { tx } = scope;
  const text = q.trim();
  const digits = text.replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  const number = /^\d{1,9}$/.test(digits) ? Number(digits) : null;
  const read = text && allows(access, 'customer.contact_details') ? parsePhone(text) : null;
  const owing =
    status === 'refund'
      ? await tx.$queryRaw<{ id: string }[]>`
          select o."id"::text from "Order" o
          where o."paid" > o."refunded" and o."paid" - o."refunded" > case
            when o."status" = 'cancelled' then 0
            else o."total" - (select coalesce(sum(r."amount"), 0) from "OrderReturn" r
              where r."businessId" = o."businessId" and r."orderId" = o."id") end
          order by o."number" desc limit 1000`
      : [];
  const rows = await tx.order.findMany({
    where: {
      AND: [
        limitTo(grant),
        status === 'refund' ? { id: { in: owing.map((one) => one.id) } } : status ? { status } : {},
        text
          ? {
              OR: [
                ...(number === null ? [] : [{ number }]),
                ...(read?.ok ? [{ phone: read.e164 }] : []),
                { trackingCode: digits.toUpperCase() },
                { shipmentCode: digits.toUpperCase() },
                { rowsParcel_order: { some: { trackingCode: digits.toUpperCase() } } },
                { name: { contains: text, mode: 'insensitive' as const } },
              ],
            }
          : {},
      ],
      ...(channel ? { channel } : {}),
      ...(contactId ? { contact: { OR: [{ id: contactId }, { mergedIntoId: contactId }] } } : {}),
      ...(before ? { number: { lt: before } } : {}),
    },
    orderBy: { number: 'desc' },
    take,
    include: {
      contact: { select: { name: true, branchId: true, ownerId: true } },
      conversation: chat,
      returns: { select: { amount: true } },
    },
  });
  const customers = grantOf(access, 'customer.view');
  return rows.map((row) => ({
    id: row.id,
    number: row.number,
    total: row.total,
    createdAt: row.createdAt,
    owed: owedOf(
      row,
      row.returns.reduce((sum, one) => sum + one.amount, 0n),
    ),
    status: statusOf(row),
    channel: z.enum(CHANNELS).parse(row.channel),
    currency: currencyOf(row.currency),
    // A stranger's chat must not show the name of a customer to somebody who may not see them.
    name:
      row.contact && (!isGuess(row) || covers(customers, row.contact))
        ? row.contact.name
        : row.name,
  }));
}

/** Everything about one order that this person may see. */
export async function orderById(scope: TenantScope, orderId: string) {
  const { grant, access } = await look(scope, 'order.view');
  const { tx } = scope;
  const found = onlyAllowed(
    grant,
    await tx.order.findFirst({
      where: { id: z.uuid().parse(orderId) },
      include: {
        zone: { select: { name: true, days: true } },
        branch: { select: { name: true } },
        contact: { select: { id: true, name: true, branchId: true, ownerId: true } },
        conversation: chat,
        lines: {
          orderBy: { position: 'asc' },
          include: { variant: { select: { productId: true, barcode: true } } },
        },
        events: { orderBy: { id: 'desc' }, take: 50 },
        returns: { orderBy: { id: 'desc' }, include: { lines: true } },
        payments: { orderBy: { id: 'desc' }, take: 20 },
        refunds: { orderBy: { id: 'desc' } },
      },
    }),
  );
  const {
    rule,
    payments,
    refunds,
    returns,
    lines: found_,
    contact,
    conversation,
    ...order
  } = found;
  const covered = (
    action: Parameters<typeof grantOf>[1],
    record: { branchId: string; ownerId: string } = order,
  ) => covers(grantOf(access, action), record);
  const seesContact = covered('customer.contact_details');
  const seesMoney = covered('payment.view');
  const seesCost = allows(access, 'stock.view');
  const guess = isGuess({ contactId: order.contactId, conversation });
  const returned = returns.reduce((sum, one) => sum + one.amount, 0n);
  return {
    ...order,
    // A stranger's chat must not show the name of a customer to somebody who may not see them.
    contact:
      contact && (!guess || covered('customer.view', contact))
        ? { id: contact.id, name: contact.name }
        : null,
    isGuess: guess,
    owed: owedOf(order, returned),
    open: order.status === 'cancelled' ? 0n : openOf(order, returned),
    status: statusOf(order),
    channel: z.enum(CHANNELS).parse(order.channel),
    currency: currencyOf(order.currency),
    rule: readRule(rule),
    phone: seesContact ? order.phone : null,
    address: seesContact ? order.address : '',
    postalCode: seesContact ? order.postalCode : null,
    lines: found_.map(({ unitCost, variant, ...one }) => ({
      ...one,
      ...variant,
      unitCost: seesCost ? unitCost : null,
    })),
    returns,
    returned,
    payments: seesMoney
      ? payments.map(
          ({ id, provider, method, status, amount, receipt, createdAt, verifiedAt }) => ({
            id,
            provider,
            method,
            status,
            amount,
            receipt,
            at: verifiedAt ?? createdAt,
          }),
        )
      : [],
    refunds: seesMoney ? refunds : [],
    may: {
      edit: covered('order.edit'),
      cancel: covered('order.cancel'),
      pay: covered('payment.record'),
      refund: covered('payment.refund'),
      seesContact,
    },
  };
}
