import { z } from 'zod';
import type { Access } from '@/lib/access';
import { onlyAllowed } from '@/lib/access/records';
import { requireModule } from '@/lib/business/modules';
import { writeAudit } from '@/lib/audit';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { amount, audited, begin, currencyOf, price } from './common';
import { defaultWarehouse } from './setting';

const label = { id: true, name: true } as const;

/** The branch comes from a checked record (order, conversation) or the staff member's scope. */
export async function activeBranch({ tx }: TenantScope, branchId: string) {
  const branch = await tx.branch.findFirst({
    where: { id: z.uuid().parse(branchId), deletedAt: null },
    select: label,
  });
  if (!branch) throw new AppError('not_found');
  return branch;
}

export async function catalogueBranch(
  scope: TenantScope,
  { branches }: Access,
  requested?: string,
) {
  if (requested !== undefined) {
    if (branches !== 'all' && !branches.includes(requested)) throw new AppError('not_found');
    return activeBranch(scope, requested);
  }
  const where = { deletedAt: null, ...(branches === 'all' ? {} : { id: { in: [...branches] } }) };
  const main = await scope.tx.warehouse.findFirst({
    where: { isDefault: true, deletedAt: null, branch: where },
    select: { branch: { select: label } },
  });
  const branch =
    main?.branch ??
    (await scope.tx.branch.findFirst({ where, select: label, orderBy: { id: 'asc' } }));
  if (!branch) throw new AppError('not_found');
  return branch;
}

/** A read never opens a warehouse. An empty branch has no stock, even if another has plenty. */
export async function findWarehouse({ tx }: TenantScope, branchId?: string) {
  if (branchId === undefined) {
    const main = await tx.warehouse.findFirst({
      where: { isDefault: true, deletedAt: null, branch: { deletedAt: null } },
      select: { id: true, branchId: true },
    });
    if (main) return main;
    const first = await tx.branch.findFirst({
      where: { deletedAt: null },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    if (!first) return null;
    branchId = first.id;
  }
  return tx.warehouse.findFirst({
    where: { deletedAt: null, branch: { deletedAt: null }, branchId },
    orderBy: [{ isDefault: 'desc' }, { id: 'asc' }],
    select: { id: true, branchId: true },
  });
}

/** Called under the business lock. Keep the original warehouse for existing stock and imports. */
export async function warehouseFor(scope: TenantScope, branchId: string) {
  const branch = await activeBranch(scope, branchId);
  const main = await defaultWarehouse(scope);
  if (main.branchId === branch.id) return main;
  const existing = await findWarehouse(scope, branch.id);
  if (existing) return existing;
  const row = await scope.tx.warehouse.create({
    data: {
      businessId: scope.businessId,
      branchId: branch.id,
      name: branch.name,
      isDefault: false,
    },
    select: { id: true, branchId: true },
  });
  await writeAudit(scope, {
    action: 'stock.warehouse',
    targetType: 'Warehouse',
    targetId: row.id,
    after: { branchId },
  });
  return row;
}

export async function branchPrices(
  { tx }: TenantScope,
  branchId: string | undefined,
  ids: string[],
  currency: string,
) {
  if (branchId === undefined) return new Map<string, bigint>();
  const prices = await tx.branchPrice.findMany({
    where: { branchId, deletedAt: null, currency, variantId: { in: ids } },
    select: { variantId: true, price: true },
  });
  return new Map(prices.map((row) => [row.variantId, row.price]));
}

const change = z.strictObject({
  branchId: z.uuid(),
  variantId: z.uuid(),
  version: z.int().nonnegative(),
  price: amount.nullable(),
});

/** Version zero means there has never been an override. Resetting keeps the version for stale forms. */
export async function setBranchPrice(scope: TenantScope, raw: z.input<typeof change>) {
  const { grant } = await begin(scope, 'price.change');
  await requireModule(scope, 'branches');
  const { branchId, variantId, version, price: value } = onlyAllowed(grant, change.parse(raw));
  await activeBranch(scope, branchId);
  const { tx, businessId } = scope;
  const variant = await tx.productVariant.findFirst({
    where: { id: variantId, enabled: true, product: { status: { not: 'archived' } } },
    select: { product: { select: { currency: true } } },
  });
  if (!variant) throw new AppError('not_found');
  const currency = currencyOf(variant.product.currency);
  if (value !== null) price(value, currency);
  const key = { businessId, branchId, variantId };
  const old = await tx.branchPrice.findFirst({ where: key });
  if ((old?.version ?? 0) !== version) throw new AppError('crm.conflict');
  const before = old && !old.deletedAt ? old.price : null;
  if (before === value) return;
  const row = old
    ? await tx.branchPrice.update({
        where: { id: old.id, version },
        data: {
          price: value ?? old.price,
          currency,
          deletedAt: value === null ? await databaseNow(tx) : null,
          version: { increment: 1 },
        },
      })
    : await tx.branchPrice.create({ data: { ...key, price: value!, currency } });
  await writeAudit(scope, {
    action: 'stock.branchPrice',
    targetType: 'BranchPrice',
    targetId: row.id,
    before: { price: audited(before, currency) },
    after: { branchId, variantId, price: audited(value, currency) },
  });
}
