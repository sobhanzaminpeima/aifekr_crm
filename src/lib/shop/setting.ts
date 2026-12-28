import { z } from 'zod';
import { writeAudit } from '@/lib/audit';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { amount, audited, begin, currencyOf, lines, look, price } from './common';

/** The settings of the shop. They come into being with what most shops need. */
export async function shopSetting({ tx, businessId }: TenantScope) {
  const found = await tx.shopSetting.findFirst();
  if (found) return { ...found, currency: currencyOf(found.currency) };
  const { region } = await tx.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { region: true },
  });
  await tx.shopSetting.createMany({
    data: [{ businessId, currency: region === 'iran' ? 'IRR' : 'USD' }],
    skipDuplicates: true,
  });
  const made = await tx.shopSetting.findFirstOrThrow();
  return { ...made, currency: currencyOf(made.currency) };
}

/** The original place for imports and operations without an explicit branch. */
export async function defaultWarehouse(scope: TenantScope) {
  const { tx, businessId } = scope;
  const where = { isDefault: true, deletedAt: null };
  const select = { id: true, branchId: true, name: true } as const;
  const found = await tx.warehouse.findFirst({ where, select });
  if (found && (await tx.branch.count({ where: { id: found.branchId, deletedAt: null } })))
    return found;
  const branch = await tx.branch.findFirst({
    where: { deletedAt: null },
    orderBy: { id: 'asc' },
    select: { id: true, name: true },
  });
  if (!branch) throw new AppError('not_found');
  if (found) {
    // Its original branch closed. Reuse the next branch's shelf, including any existing goods.
    const existing = await tx.warehouse.findFirst({
      where: { branchId: branch.id, deletedAt: null },
      select,
      orderBy: { id: 'asc' },
    });
    if (existing) return existing;
    return tx.warehouse.create({
      data: { businessId, branchId: branch.id, name: branch.name },
      select,
    });
  }
  await tx.warehouse.createMany({
    data: [{ businessId, branchId: branch.id, name: branch.name, isDefault: true }],
    skipDuplicates: true,
  });
  return tx.warehouse.findFirstOrThrow({ where, select });
}

export async function readSetting(scope: TenantScope) {
  await look(scope, 'product.view');
  return shopSetting(scope);
}

const input = z.strictObject({
  version: z.int().positive(),
  holdMinutes: z.int().min(5).max(1440),
  shippingFee: amount,
  freeShippingFrom: amount.nullable(),
  handLimit: z.int().min(0).max(10_000),
  lowStock: z.int().min(0).max(9_999),
  greeting: lines(500),
});
export async function saveSetting(scope: TenantScope, raw: z.input<typeof input>) {
  await begin(scope, 'price.change');
  const { version, ...data } = input.parse(raw);
  const before = await shopSetting(scope);
  price(data.shippingFee, before.currency);
  if (data.freeShippingFrom !== null) price(data.freeShippingFrom, before.currency);
  const { count } = await scope.tx.shopSetting.updateMany({
    where: { id: before.id, version },
    data: { ...data, version: { increment: 1 } },
  });
  if (!count) throw new AppError('crm.conflict');
  const shown = ({ holdMinutes, shippingFee, freeShippingFrom, handLimit }: typeof data) => ({
    holdMinutes,
    shippingFee: audited(shippingFee, before.currency),
    freeShippingFrom: audited(freeShippingFrom, before.currency),
    handLimit: handLimit / 100,
  });
  await writeAudit(scope, {
    action: 'shop.setting',
    targetType: 'ShopSetting',
    targetId: before.id,
    before: shown(before),
    after: shown(data),
  });
}

/** What the delivery of goods of this value costs. */
export const shippingFor = (
  goods: bigint,
  { shippingFee, freeShippingFrom }: { shippingFee: bigint; freeShippingFrom: bigint | null },
): bigint => (freeShippingFrom !== null && goods >= freeShippingFrom ? 0n : shippingFee);

const channel = z.strictObject({ id: z.uuid(), isOn: z.boolean() });
/** Opens or closes the shop in one bot. The bot itself stays connected, for its messages. */
export async function switchShop(scope: TenantScope, raw: z.input<typeof channel>) {
  await begin(scope, 'channel.connect');
  const { id, isOn } = channel.parse(raw);
  const { count } = await scope.tx.channelConnection.updateMany({
    where: { id, medium: 'telegram', deletedAt: null, shopOn: !isOn },
    data: { shopOn: isOn },
  });
  if (!count) return;
  await writeAudit(scope, {
    action: 'shop.channel',
    targetType: 'ChannelConnection',
    targetId: id,
    after: { isOn },
  });
}
