import { z } from 'zod';
import { onlyAllowed } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { searchText } from '@/lib/text/normalize';
import { carrierFor } from './carrier';
import { amount, audited, begin, line, look, price } from './common';
import { shopSetting } from './setting';

const places = z.array(line(80)).min(1).max(100);
const revision = z.strictObject({ id: z.uuid(), version: z.int().positive() });
const input = z.strictObject({
  previous: revision.optional(),
  branchId: z.uuid(),
  name: line(80),
  places,
  fee: amount,
  freeFrom: amount.nullable(),
  days: z.int().min(0).max(365),
});
const select = {
  id: true,
  name: true,
  branchId: true,
  places: true,
  fee: true,
  freeFrom: true,
  currency: true,
  days: true,
  version: true,
} as const;
type Rate = {
  fee: bigint;
  freeFrom: bigint | null;
  currency: string;
  days: number;
  branchId: string;
  name: string;
};
const summary = (zone: Rate) => ({
  name: zone.name,
  branchId: zone.branchId,
  fee: audited(zone.fee, zone.currency),
  freeFrom: audited(zone.freeFrom, zone.currency),
  days: zone.days,
});

export async function shippingSettings(scope: TenantScope) {
  await look(scope, 'price.change');
  const { currency } = await shopSetting(scope);
  const branches = await scope.tx.branch.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
  const rows = await scope.tx.shippingZone.findMany({
    where: { deletedAt: null, currency, branch: { deletedAt: null } },
    select,
    orderBy: { name: 'asc' },
  });
  return {
    branches,
    currency,
    zones: rows.map((row) => ({ ...row, places: places.parse(row.places) })),
  };
}

/** A destination has one rate in a branch. Changing a rate never moves it to another branch. */
export async function saveZone(scope: TenantScope, raw: z.input<typeof input>) {
  const { grant } = await begin(scope, 'price.change');
  const { previous, ...zone } = onlyAllowed(grant, input.parse(raw));
  const { tx, businessId } = scope;
  const { currency } = await shopSetting(scope);
  if (!(await tx.branch.count({ where: { id: zone.branchId, deletedAt: null } })))
    throw new AppError('not_found');
  price(zone.fee, currency);
  if (zone.freeFrom !== null) price(zone.freeFrom, currency);
  const rows = await tx.shippingZone.findMany({
    where: { branchId: zone.branchId, deletedAt: null },
    select,
  });
  const old = rows.find((row) => row.id === previous?.id);
  if (previous && !old) throw new AppError('not_found');
  if (previous && previous.version !== old?.version) throw new AppError('crm.conflict');
  const names = new Set(zone.places.map(searchText));
  if (names.has('') || names.size !== zone.places.length || !searchText(zone.name))
    throw new AppError('shop.invalid');
  if (
    rows.some(
      (row) =>
        row.id !== old?.id &&
        (searchText(row.name) === searchText(zone.name) ||
          places.parse(row.places).some((place) => names.has(searchText(place)))),
    )
  )
    throw new AppError('shop.zone_exists');
  const data = { ...zone, currency };
  const row = old
    ? await tx.shippingZone.update({
        where: { id: old.id, version: old.version },
        data: {
          name: zone.name,
          places: zone.places,
          fee: zone.fee,
          freeFrom: zone.freeFrom,
          days: zone.days,
          version: { increment: 1 },
        },
      })
    : await tx.shippingZone.create({ data: { ...data, businessId } });
  await writeAudit(scope, {
    action: old ? 'shop.zoneEdit' : 'shop.zoneAdd',
    targetType: 'ShippingZone',
    targetId: row.id,
    before: old ? summary(old) : undefined,
    after: summary(row),
  });
  return row.id;
}

export async function archiveZone(scope: TenantScope, raw: z.input<typeof revision>) {
  const { grant } = await begin(scope, 'price.change');
  const { id, version } = revision.parse(raw);
  const { tx } = scope;
  const old = onlyAllowed(
    grant,
    await tx.shippingZone.findFirst({ where: { id, deletedAt: null }, select }),
  );
  const { count } = await tx.shippingZone.updateMany({
    where: { id, version, deletedAt: null },
    data: { deletedAt: await databaseNow(tx), version: { increment: 1 } },
  });
  if (!count) throw new AppError('crm.conflict');
  await writeAudit(scope, {
    action: 'shop.zoneArchive',
    targetType: 'ShippingZone',
    targetId: id,
    before: summary(old),
    after: { archived: true },
  });
}

/** Rates are shared within a branch. Only the order service decides which customer is eligible. */
async function shippingBranch(scope: TenantScope, raw: string) {
  const { grant } = await look(scope, 'order.edit');
  const { branchId } = onlyAllowed({ ...grant, owner: null }, { branchId: z.uuid().parse(raw) });
  if (!(await scope.tx.branch.count({ where: { id: branchId, deletedAt: null } })))
    throw new AppError('not_found');
  return branchId;
}

export async function zoneChoices(scope: TenantScope, raw: string) {
  const branchId = await shippingBranch(scope, raw);
  const { currency } = await shopSetting(scope);
  const rows = await scope.tx.shippingZone.findMany({
    where: { branchId, currency, deletedAt: null },
    orderBy: { name: 'asc' },
    select,
  });
  return rows.map((row) => ({ ...row, places: places.parse(row.places) }));
}

const route = z.union([z.literal('shipping'), z.literal('pickup'), z.uuid()]);
// A staff member can type the ordinary fee. A named service is priced on the server.
export const freightInput = z.union([amount, z.strictObject({ route, amount: amount.optional() })]);
export type FreightInput = z.input<typeof freightInput>;
export const routeOf = (order: { delivery: string | null; zoneId: string | null }) =>
  order.delivery === 'pickup' ? 'pickup' : (order.zoneId ?? 'shipping');

/** pickup and zones always win over (and reject) a typed amount. */
export async function orderFreight(
  scope: TenantScope,
  goods: bigint,
  currency: string,
  branchId: string | undefined,
  input?: FreightInput,
) {
  const choice = freightInput.optional().parse(input);
  const selected = typeof choice === 'object' ? choice.route : 'shipping';
  const manual = typeof choice === 'bigint' ? choice : choice?.amount;
  if (selected === 'shipping') return { delivery: 'shipping', zoneId: null, fee: manual };
  if (!branchId || manual !== undefined) throw new AppError('shop.invalid');
  if (scope.actor.type !== 'system' || scope.actor.id !== 'store')
    await shippingBranch(scope, branchId);
  if (selected === 'pickup') return { delivery: 'pickup', zoneId: null, fee: 0n };
  const zone = await scope.tx.shippingZone.findFirst({
    where: { id: selected, branchId, currency, deletedAt: null },
    select,
  });
  if (!zone) throw new AppError('shop.zone_unavailable');
  const { fee } = carrierFor('manual').rate(goods, zone);
  return { delivery: 'shipping', zoneId: zone.id, fee };
}
