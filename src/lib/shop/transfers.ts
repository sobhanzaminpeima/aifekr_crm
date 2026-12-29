import { z } from 'zod';
import { allows, type Access } from '@/lib/access';
import { onlyAllowed } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import { requireModule } from '@/lib/business/modules';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { warehouseFor } from './branches';
import { begin, look } from './common';
import { byVariant, moveStock } from './stock';

const line = z.strictObject({
  variantId: z.uuid().toLowerCase(),
  quantity: z.int().positive().max(999_999),
});
const unique = (lines: { variantId: string }[]) =>
  new Set(lines.map((row) => row.variantId)).size === lines.length;
const request = z.strictObject({
  nonce: z.uuid().toLowerCase(),
  source: z.uuid().toLowerCase(),
  destination: z.uuid().toLowerCase(),
  lines: z.array(line).min(1).max(250).refine(unique),
});
const revision = z.strictObject({ id: z.uuid(), version: z.int().positive() });
const decision = revision.extend({ approve: z.boolean() });
const receipt = revision.extend({
  lines: z
    .array(line.extend({ quantity: z.int().nonnegative() }))
    .min(1)
    .max(250)
    .refine(unique),
});

const details = {
  source: { select: { branchId: true, branch: { select: { name: true } } } },
  destination: { select: { branchId: true, branch: { select: { name: true } } } },
  rowsStockTransferLine_transfer: {
    orderBy: { variantId: 'asc' },
    select: {
      id: true,
      variantId: true,
      quantity: true,
      received: true,
      variant: { select: { sku: true, values: true, product: { select: { name: true } } } },
    },
  },
} as const;
const endpoints = {
  source: { deletedAt: null, branch: { deletedAt: null } },
  destination: { deletedAt: null, branch: { deletedAt: null } },
};
const canDecide = (access: Access, requesterId: string) =>
  access.membershipId !== requesterId &&
  ['owner', 'manager', 'branch_manager'].includes(access.role);

async function start(scope: TenantScope) {
  const rights = await begin(scope, 'stock.edit');
  await requireModule(scope, 'branches');
  return rights;
}
async function checkGoods(scope: TenantScope, ids: string[]) {
  const count = await scope.tx.productVariant.count({
    where: {
      id: { in: ids },
      enabled: true,
      product: { trackStock: true, status: { not: 'archived' } },
    },
  });
  if (count !== ids.length) throw new AppError('not_found');
}

/** Asking changes neither shelf. Reusing the request key for different goods is a conflict. */
export async function requestTransfer(scope: TenantScope, raw: z.input<typeof request>) {
  const { access, grant } = await start(scope);
  const { nonce: key, source, destination, lines } = request.parse(raw);
  onlyAllowed(grant, { branchId: source });
  onlyAllowed(grant, { branchId: destination });
  if (source === destination) throw new AppError('shop.invalid');
  const { tx, businessId } = scope;
  const requesterId = access.membershipId;
  const sorted = byVariant(lines);
  const old = await tx.stockTransfer.findFirst({ where: { key }, include: details });
  if (old) {
    const rows = old.rowsStockTransferLine_transfer;
    if (
      old.requesterId !== requesterId ||
      old.source.branchId !== source ||
      old.destination.branchId !== destination ||
      rows.length !== sorted.length ||
      sorted.some(
        ({ variantId, quantity }, i) =>
          rows[i]?.variantId !== variantId || rows[i]?.quantity !== quantity,
      )
    )
      throw new AppError('crm.conflict');
    return old.id;
  }
  await checkGoods(
    scope,
    sorted.map((row) => row.variantId),
  );
  const sourceId = (await warehouseFor(scope, source)).id;
  const destinationId = (await warehouseFor(scope, destination)).id;
  const { id } = await tx.stockTransfer.create({
    data: { businessId, key, sourceId, destinationId, requesterId },
  });
  await tx.stockTransferLine.createMany({
    data: sorted.map((row) => ({ ...row, businessId, transferId: id })),
  });
  await writeAudit(scope, {
    action: 'stock.transferAsk',
    targetType: 'StockTransfer',
    targetId: id,
    after: { source, destination, lines: sorted },
  });
  return id;
}

async function open(scope: TenantScope, id: string, side: 'source' | 'destination') {
  const { access, grant } = await start(scope);
  const row = await scope.tx.stockTransfer.findFirst({
    where: { id, ...endpoints },
    include: details,
  });
  if (!row) throw new AppError('not_found');
  onlyAllowed(grant, row[side]);
  return { access, row, lines: row.rowsStockTransferLine_transfer };
}

const outgoing = (lineId: string) => 'transfer:out:' + lineId;
/** A second person at the source decides. Approval and the whole dispatch commit together. */
export async function decideTransfer(scope: TenantScope, raw: z.input<typeof decision>) {
  const { id, version, approve } = decision.parse(raw);
  const { access, row, lines } = await open(scope, id, 'source');
  if (!canDecide(access, row.requesterId)) throw new AppError('access.denied');
  const { tx } = scope;
  const state = approve ? 'sent' : 'refused';
  if (
    row.approverId === access.membershipId &&
    (row.state === state || (approve && row.state === 'received'))
  )
    return;
  if (row.state !== 'asked' || row.version !== version) throw new AppError('crm.conflict');
  if (approve) {
    await checkGoods(
      scope,
      lines.map((one) => one.variantId),
    );
    for (const one of lines) {
      const moved = await moveStock(scope, {
        warehouseId: row.sourceId,
        variantId: one.variantId,
        kind: 'transfer_out',
        quantity: -one.quantity,
        key: outgoing(one.id),
      });
      if (!moved) throw new AppError('crm.conflict');
    }
  }
  const { count } = await tx.stockTransfer.updateMany({
    where: { id, state: 'asked', version },
    data: {
      state,
      approverId: access.membershipId,
      decidedAt: await databaseNow(tx),
      version: { increment: 1 },
    },
  });
  if (!count) throw new AppError('crm.conflict');
  await writeAudit(scope, {
    action: approve ? 'stock.transferSend' : 'stock.transferRefuse',
    targetType: 'StockTransfer',
    targetId: id,
    before: { state: row.state },
    after: { state },
  });
}

/** One final count, including zeros. Missing pieces never appear on either shelf. */
export async function receiveTransfer(scope: TenantScope, raw: z.input<typeof receipt>) {
  const { id, version, lines: input } = receipt.parse(raw);
  const { access, row, lines } = await open(scope, id, 'destination');
  const { tx } = scope;
  const amounts = new Map(input.map((one) => [one.variantId, one.quantity]));
  if (
    lines.length !== input.length ||
    lines.some((one) => (amounts.get(one.variantId) ?? Infinity) > one.quantity)
  )
    throw new AppError('shop.invalid');
  if (
    row.state === 'received' &&
    row.receiverId === access.membershipId &&
    lines.every((one) => one.received === amounts.get(one.variantId))
  )
    return;
  if (row.state !== 'sent' || row.version !== version) throw new AppError('crm.conflict');
  const sent = await tx.stockMovement.findMany({
    where: {
      warehouseId: row.sourceId,
      kind: 'transfer_out',
      key: { in: lines.map((one) => outgoing(one.id)) },
    },
    select: { key: true, unitCost: true },
  });
  const costs = new Map(sent.map((one) => [one.key, one.unitCost]));
  for (const one of lines) {
    const received = amounts.get(one.variantId)!;
    const unitCost = costs.get(outgoing(one.id));
    if (unitCost === undefined) throw new AppError('crm.conflict');
    if (received > 0) {
      const moved = await moveStock(scope, {
        warehouseId: row.destinationId,
        variantId: one.variantId,
        kind: 'transfer_in',
        quantity: received,
        unitCost,
        key: 'transfer:in:' + one.id,
      });
      if (!moved) throw new AppError('crm.conflict');
    }
    await tx.stockTransferLine.update({
      where: { id: one.id },
      data: { received, version: { increment: 1 } },
    });
  }
  const { count } = await tx.stockTransfer.updateMany({
    where: { id, version, state: 'sent' },
    data: {
      state: 'received',
      receiverId: access.membershipId,
      receivedAt: await databaseNow(tx),
      version: { increment: 1 },
    },
  });
  if (!count) throw new AppError('crm.conflict');
  await writeAudit(scope, {
    action: 'stock.transferReceive',
    targetType: 'StockTransfer',
    targetId: id,
    before: { state: row.state },
    after: { state: 'received', lines: input },
  });
}

/** Either endpoint sees this document, never the other branch's shelf. Keep all open work visible. */
export async function transfers(scope: TenantScope, branchId: string, productId: string) {
  const { grant, access } = await look(scope, 'stock.view');
  await requireModule(scope, 'branches');
  onlyAllowed(grant, { branchId: z.uuid().parse(branchId) });
  const where = {
    OR: [{ source: { branchId } }, { destination: { branchId } }],
    rowsStockTransferLine_transfer: { some: { variant: { productId: z.uuid().parse(productId) } } },
  };
  const pending = await scope.tx.stockTransfer.findMany({
    where: { ...where, state: { in: ['asked', 'sent'] } },
    include: details,
    orderBy: { id: 'asc' },
  });
  const closed = await scope.tx.stockTransfer.findMany({
    where: { ...where, state: { in: ['received', 'refused'] } },
    include: details,
    orderBy: { id: 'desc' },
    take: 50,
  });
  const edits = allows(access, 'stock.edit');
  return [...pending, ...closed].map((row) => ({
    id: row.id,
    version: row.version,
    state: z.enum(['asked', 'sent', 'refused', 'received']).parse(row.state),
    source: row.source.branch.name,
    destination: row.destination.branch.name,
    decide:
      edits &&
      row.state === 'asked' &&
      row.source.branchId === branchId &&
      canDecide(access, row.requesterId),
    receive: edits && row.state === 'sent' && row.destination.branchId === branchId,
    lines: row.rowsStockTransferLine_transfer,
  }));
}
