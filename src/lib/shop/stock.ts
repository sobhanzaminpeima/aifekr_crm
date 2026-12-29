import { z } from 'zod';
import { onlyAllowed } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { branchPrices, catalogueBranch, findWarehouse, warehouseFor } from './branches';
import { begin, look, mayBeLine, price } from './common';
import { averageCost } from './cost';
import { defaultWarehouse, shopSetting } from './setting';

// Stock changes only here. Every change is one line in the append-only StockMovement, written with
// the new number in StockItem in the same transaction. The `key` of a line says what caused it, so a
// cause that comes twice counts once. Whoever changes several variants takes them in the order of
// their ids, so that two of them never wait for each other.

export type MovementKind =
  'receive' | 'count' | 'sale' | 'cancel' | 'return' | 'transfer_out' | 'transfer_in';
type Movement = {
  warehouseId: string;
  variantId: string;
  kind: MovementKind;
  /** More than zero: goods come in. */
  quantity: number;
  /** Of goods that come in. What leaves goes at the average. */
  unitCost?: bigint;
  key: string;
  orderId?: string;
  note?: string;
  /** The pieces were promised to an order, and leave now. */
  fromHeld?: boolean;
};
type Item = { id: string; onHand: number; held: number; averageCost: bigint };

export const byVariant = <T extends { variantId: string }>(items: readonly T[]): T[] =>
  items.toSorted((a, b) => (a.variantId < b.variantId ? -1 : a.variantId > b.variantId ? 1 : 0));

/** The row of one variant in one place, locked until the end of the transaction. */
async function lockItem(scope: TenantScope, warehouseId: string, variantId: string) {
  const { tx, businessId } = scope;
  const read = () => tx.$queryRaw<Item[]>`
    select "id"::text, "onHand", "held", "averageCost" from "StockItem"
    where "warehouseId" = ${warehouseId}::uuid and "variantId" = ${variantId}::uuid for update`;
  const [found] = await read();
  if (found) return found;
  await tx.stockItem.createMany({
    data: [{ businessId, warehouseId, variantId }],
    skipDuplicates: true,
  });
  const [made] = await read();
  if (!made) throw new AppError('not_found');
  return made;
}

/** Null when this cause was already counted. */
export async function moveStock(scope: TenantScope, movement: Movement) {
  const { tx, businessId, actor } = scope;
  const { warehouseId, variantId, kind, quantity, key, fromHeld = false } = movement;
  if (!Number.isSafeInteger(quantity) || quantity === 0) throw new AppError('shop.invalid');
  const item = await lockItem(scope, warehouseId, variantId);
  if (await tx.stockMovement.count({ where: { key } })) return null;
  const onHand = item.onHand + quantity;
  if (onHand < 0 || (kind === 'transfer_out' && onHand < item.held))
    throw new AppError('shop.sold_out');
  const unitCost = quantity > 0 ? (movement.unitCost ?? item.averageCost) : item.averageCost;
  const average = averageCost(item.onHand, item.averageCost, quantity, unitCost);
  await tx.stockItem.updateMany({
    where: { id: item.id },
    data: {
      onHand,
      averageCost: average,
      version: { increment: 1 },
      ...(fromHeld ? { held: item.held + quantity } : {}),
    },
  });
  await tx.stockMovement.createMany({
    data: [
      {
        businessId,
        warehouseId,
        variantId,
        orderId: movement.orderId ?? null,
        kind,
        quantity,
        unitCost,
        onHand,
        averageCost: average,
        key,
        note: movement.note || null,
        actorType: actor.type,
        actorId: actor.id,
      },
    ],
  });
  return { onHand, unitCost, averageCost: average };
}

type Wanted = { lineId: string; variantId: string; quantity: number };

/**
 * Promises pieces to the lines of an order: all of them or, with an error, none. One conditional
 * update decides, so of fifty buyers of the last piece exactly one gets it.
 */
export async function holdStock(
  scope: TenantScope,
  warehouseId: string,
  wanted: readonly Wanted[],
): Promise<void> {
  const { tx, businessId } = scope;
  for (const { lineId, variantId, quantity } of byVariant(wanted)) {
    const count = await tx.$executeRaw`
      update "StockItem" set "held" = "held" + ${quantity}::int, "version" = "version" + 1,
        "updatedAt" = now()
      where "warehouseId" = ${warehouseId}::uuid and "variantId" = ${variantId}::uuid
        and "onHand" - "held" >= ${quantity}::int`;
    if (count !== 1) throw new AppError('shop.sold_out');
    await tx.stockHold.upsert({
      where: { businessId_lineId_warehouseId: { businessId, lineId, warehouseId } },
      create: { businessId, warehouseId, variantId, lineId, quantity },
      update: { quantity, state: 'held', version: { increment: 1 } },
    });
  }
}

/** Cash already changed hands. Keep existing reservations intact. Only the available
 * pieces leave the stock ledger. Each remaining piece is an explicit manager discrepancy. */
export async function holdRecordedSale(
  s: TenantScope,
  warehouseId: string,
  orderId: string,
  wanted: readonly Wanted[],
) {
  const available: Wanted[] = [];
  for (const line of byVariant(wanted)) {
    const item = await lockItem(s, warehouseId, line.variantId);
    const quantity = Math.min(line.quantity, Math.max(0, item.onHand - item.held));
    if (quantity) available.push({ ...line, quantity });
    if (quantity < line.quantity)
      await s.tx.tillConflict.createMany({
        data: [
          {
            businessId: s.businessId,
            orderId,
            variantId: line.variantId,
            missing: line.quantity - quantity,
          },
        ],
      });
  }
  await holdStock(s, warehouseId, available);
}

const openHolds = ({ tx }: TenantScope, orderId: string) =>
  tx.stockHold.findMany({
    where: { state: 'held', line: { orderId } },
    orderBy: { variantId: 'asc' },
    select: { id: true, warehouseId: true, variantId: true, lineId: true, quantity: true },
  });

/** Gives promised pieces free again. The caller holds the lock of the order. */
export async function releaseStock(scope: TenantScope, orderId: string): Promise<void> {
  const { tx } = scope;
  for (const hold of await openHolds(scope, orderId)) {
    const { count } = await tx.stockHold.updateMany({
      where: { id: hold.id, state: 'held' },
      data: { state: 'released', version: { increment: 1 } },
    });
    if (!count) continue;
    await tx.stockItem.updateMany({
      where: { warehouseId: hold.warehouseId, variantId: hold.variantId },
      data: { held: { decrement: hold.quantity }, version: { increment: 1 } },
    });
  }
}

/** The promised pieces are sold: they leave at the average cost, which the line keeps. */
export async function sellStock(scope: TenantScope, orderId: string): Promise<void> {
  const { tx } = scope;
  for (const hold of await openHolds(scope, orderId)) {
    const { count } = await tx.stockHold.updateMany({
      where: { id: hold.id, state: 'held' },
      data: { state: 'taken', version: { increment: 1 } },
    });
    if (!count) continue;
    const moved = await moveStock(scope, {
      warehouseId: hold.warehouseId,
      variantId: hold.variantId,
      kind: 'sale',
      quantity: -hold.quantity,
      key: `sale:${orderId}:${hold.lineId}`,
      orderId,
      fromHeld: true,
    });
    if (moved)
      await tx.orderLine.updateMany({
        where: { id: hold.lineId },
        data: { unitCost: moved.unitCost },
      });
  }
}

/** Free pieces in one branch. No warehouse means nothing to promise. */
async function freeStock(
  scope: TenantScope,
  variantIds: readonly string[],
  branchId?: string,
): Promise<Map<string, number>> {
  const warehouse = await findWarehouse(scope, branchId);
  if (!warehouse) return new Map();
  const rows = await scope.tx.stockItem.findMany({
    where: { variantId: { in: [...variantIds] }, warehouseId: warehouse.id },
    select: { variantId: true, onHand: true, held: true },
  });
  return new Map(rows.map((row) => [row.variantId, Math.max(0, row.onHand - row.held)]));
}

/** Staff are scoped even when a caller omits the branch. Buyer channels supply their own record. */
export async function offer(
  scope: TenantScope,
  ids: string[],
  currency: string,
  requested?: string,
) {
  let branchId = requested;
  if (scope.actor.type === 'user') {
    const { access } = await look(scope, 'product.view');
    if (requested !== undefined || access.branches !== 'all')
      branchId = (await catalogueBranch(scope, access, requested)).id;
  }
  const free = await freeStock(scope, ids, branchId);
  const prices = await branchPrices(scope, branchId, ids, currency);
  return { free, prices };
}

const count = z.strictObject({
  branchId: z.uuid().optional(),
  /** One for each time that somebody presses the button, so a repeat does not count twice. */
  nonce: z.uuid(),
  note: mayBeLine(200).default(''),
  items: z
    .array(
      z.strictObject({
        variantId: z.uuid(),
        /** What the person saw, and what it should be. Sales in between stay counted. */
        seen: z.int().min(0).max(999_999),
        stock: z.int().min(0).max(999_999),
        unitCost: z.bigint().nonnegative().optional(),
      }),
    )
    .min(1)
    .max(500),
});
/** Goods came in, or somebody has counted. */
export async function countStock(scope: TenantScope, raw: z.input<typeof count>): Promise<number> {
  const { grant } = await begin(scope, 'stock.edit');
  const { branchId, nonce, note, items } = count.parse(raw);
  if (branchId) onlyAllowed(grant, { branchId });
  const warehouse = onlyAllowed(
    grant,
    branchId ? await warehouseFor(scope, branchId) : await defaultWarehouse(scope),
  );
  const { currency } = await shopSetting(scope);
  const known = await scope.tx.productVariant.findMany({
    where: { id: { in: items.map((item) => item.variantId) }, product: { trackStock: true } },
    select: { id: true, cost: true },
  });
  const costs = new Map(known.map(({ id, cost }) => [id, cost]));
  let changed = 0;
  for (const { variantId, seen, stock, unitCost } of byVariant(items)) {
    if (!costs.has(variantId)) throw new AppError('not_found');
    if (unitCost !== undefined) price(unitCost, currency);
    if (stock === seen) continue;
    const cost = unitCost ?? costs.get(variantId) ?? undefined;
    const moved = await moveStock(scope, {
      warehouseId: warehouse.id,
      variantId,
      kind: stock > seen ? 'receive' : 'count',
      quantity: stock - seen,
      unitCost: cost,
      key: `count:${nonce}:${variantId}`,
      note,
    });
    if (moved) changed++;
  }
  if (changed)
    await writeAudit(scope, {
      action: 'stock.count',
      targetType: 'Warehouse',
      targetId: warehouse.id,
      after: { count: changed, note },
    });
  return changed;
}

/** The last movements of a product, for its page. */
export async function movements(scope: TenantScope, productId: string) {
  const { grant } = await look(scope, 'stock.view');
  return scope.tx.stockMovement.findMany({
    where: {
      variant: { productId: z.uuid().parse(productId) },
      ...(grant.branches === 'all' ? {} : { warehouse: { branchId: { in: [...grant.branches] } } }),
    },
    orderBy: { id: 'desc' },
    take: 50,
    select: {
      id: true,
      createdAt: true,
      kind: true,
      quantity: true,
      onHand: true,
      note: true,
      warehouse: { select: { branch: { select: { name: true } } } },
      variant: { select: { values: true, sku: true } },
      order: { select: { id: true, number: true } },
    },
  });
}
