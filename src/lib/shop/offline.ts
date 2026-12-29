import { z } from 'zod';
import { authorize } from '@/lib/access';
import { onlyAllowed } from '@/lib/access/records';
import { hashToken } from '@/lib/accounts/token';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { begin, line, orderLines } from './common';
import { branchPrices, warehouseFor } from './branches';
import { titleOf } from './catalog';
import { postSale } from './counter';
import { sweepExpired } from './orders';
import { drawer } from './till';
import { offlineQuote, type OfflineSale, type Register, type Session } from './offline-pricing';

const register = z.strictObject({ shiftId: z.uuid(), device: z.uuid() });
const session = register.extend({ id: z.uuid() });
const sale = z.strictObject({
  position: z.int().positive(),
  currency: z.string().length(3),
  total: z.string().regex(/^\d{1,19}$/),
  lines: orderLines.refine((rows) => new Set(rows.map((x) => x.variantId)).size === rows.length),
});
const snapshot = z.object({
  deviceHash: z.string(),
  items: z.array(
    z.object({
      variantId: z.uuid(),
      productId: z.uuid(),
      title: z.string(),
      sku: z.string(),
      barcode: z.string().nullable(),
      unitPrice: z.string(),
      taxRate: z.int(),
      taxIncluded: z.boolean(),
      tracked: z.boolean(),
    }),
  ),
});
const key = (shiftId: string) => 'offline:' + shiftId;
async function checked(s: TenantScope, raw: Register) {
  const { shiftId, device } = register.parse(raw);
  const desk = await drawer(s, shiftId);
  await authorize(s, 'product.view');
  const cart = await s.tx.cart.findFirst({
    where: { openKey: key(shiftId), channel: 'pos', step: 'offline' },
  });
  const saved = cart ? snapshot.parse(cart.draft) : null;
  if (saved && saved.deviceHash !== hashToken(device)) throw new AppError('crm.conflict');
  return { desk, cart, saved };
}

/** Keep one register per shift. The server keeps the authoritative price list.
 * The Cart version is the next expected position, even across retries and clock changes. */
export async function prepareOffline(s: TenantScope, raw: Register) {
  const { desk, cart, saved } = await checked(s, raw);
  const { currency, branchId, shift } = desk;
  if (cart && saved) return { id: cart.id, currency, items: saved.items };
  const variants = await s.tx.productVariant.findMany({
    where: { enabled: true, product: { status: 'active', currency } },
    orderBy: { sku: 'asc' },
    select: {
      id: true,
      sku: true,
      barcode: true,
      price: true,
      values: true,
      productId: true,
      product: {
        select: {
          name: true,
          trackStock: true,
          taxRate: { select: { rate: true, included: true } },
        },
      },
    },
  });
  if (!variants.length) throw new AppError('shop.empty');
  await warehouseFor(s, branchId);
  const prices = await branchPrices(
    s,
    branchId,
    variants.map((v) => v.id),
    currency,
  );
  const items = variants.map((v) => ({
    variantId: v.id,
    sku: v.sku,
    barcode: v.barcode,
    title: titleOf(v.product.name, v.values),
    productId: v.productId,
    unitPrice: String(prices.get(v.id) ?? v.price),
    tracked: v.product.trackStock,
    taxRate: v.product.taxRate?.rate ?? 0,
    taxIncluded: v.product.taxRate?.included ?? false,
  }));
  const created = await s.tx.cart.create({
    data: {
      businessId: s.businessId,
      channel: 'pos',
      currency,
      openKey: key(shift.id),
      step: 'offline',
      code: shift.id,
      draft: { deviceHash: hashToken(raw.device), items },
    },
    select: { id: true },
  });
  return { ...created, currency, items };
}

export async function syncSale(s: TenantScope, raw: Session, request: OfflineSale) {
  const { id, ...who } = session.parse(raw);
  const { desk, cart, saved } = await checked(s, who);
  if (!cart || !saved || cart.id !== id) throw new AppError('not_found');
  const { position, lines, currency, total } = sale.parse(request);
  if (currency !== desk.currency || position > cart.version) throw new AppError('crm.conflict');
  const saleKey = key(id) + ':' + position;
  if (position < cart.version) {
    const prior = await s.tx.order.findFirst({
      where: { saleKey, shiftId: who.shiftId },
      select: {
        number: true,
        total: true,
        lines: { select: { variantId: true, quantity: true }, orderBy: { position: 'asc' } },
      },
    });
    if (
      !prior ||
      prior.total.toString() !== total ||
      prior.lines.length !== lines.length ||
      prior.lines.some(
        (l, i) => l.variantId !== lines[i]?.variantId || l.quantity !== lines[i]?.quantity,
      )
    )
      throw new AppError('crm.conflict');
    return prior.number;
  }
  const found = offlineQuote(saved.items, lines, desk.currency);
  if (!found.total || String(found.total) !== total) throw new AppError('shop.price_changed');
  await sweepExpired(
    s,
    lines.map((l) => l.variantId),
  );
  const order = await postSale(s, desk, saleKey, found, {
    cash: found.total,
    card: 0n,
    transfer: 0n,
  });
  await s.tx.cart.updateMany({ where: { id }, data: { version: { increment: 1 } } });
  return order.number;
}
export async function endOffline(s: TenantScope, raw: Session, next: number) {
  const { id, ...who } = session.parse(raw);
  const { cart } = await checked(s, who);
  if (
    !cart &&
    (await s.tx.cart.count({
      where: { id, code: who.shiftId, channel: 'pos', step: 'finished', version: next + 1 },
    }))
  )
    return;
  if (!cart || cart.id !== id || cart.version !== next) throw new AppError('crm.conflict');
  await s.tx.cart.updateMany({
    where: { id },
    data: { openKey: null, step: 'finished', draft: {}, version: { increment: 1 } },
  });
}

export async function resolveShortage(s: TenantScope, id: string, reason: string) {
  const { grant, access } = await begin(s, 'stock.edit');
  await authorize(s, 'pos.close_shift');
  await authorize(s, 'pos.sell');
  const row = await s.tx.tillConflict.findFirst({
    where: { id: z.uuid().parse(id), state: 'open' },
    select: { order: { select: { branchId: true } } },
  });
  onlyAllowed(grant, row?.order);
  await s.tx.tillConflict.updateMany({
    where: { id, state: 'open' },
    data: {
      state: 'resolved',
      deciderId: access.membershipId,
      decidedAt: await databaseNow(s.tx),
      resolution: line(300).parse(reason),
      version: { increment: 1 },
    },
  });
}
