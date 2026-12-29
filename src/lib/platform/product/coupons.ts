import { z } from 'zod';
import { writePlatformAudit } from '@/lib/audit';
import { databaseNow, type PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { mayPlatform } from '@/lib/platform/actions';
import { authorizePlatform } from '@/lib/platform/authorize';
import { isId } from '@/lib/platform/business/open';
import type { PlatformProof } from '@/lib/platform/proof';
import { toLatinDigits } from '@/lib/text/digits';

// A coupon lowers the first invoice of a new customer. It is never changed: what was promised with a
// code stays, so a wrong one is retired and another one is made. The rules stand in the database.

const SHOWN = 100;

export async function listCoupons(scope: PlatformScope) {
  const me = await authorizePlatform(scope, 'money.view');
  const { tx } = scope;
  const [rows, plans, now] = [
    await tx.coupon.findMany({ orderBy: { id: 'desc' }, take: SHOWN }),
    await tx.plan.findMany({
      orderBy: [{ position: 'asc' }, { code: 'asc' }],
      select: { id: true, nameFa: true, nameEn: true, isDefault: true, retiredAt: true },
    }),
    await databaseNow(tx),
  ];
  const used = await tx.platformInvoice.groupBy({
    by: ['couponId'],
    where: { couponId: { in: rows.map(({ id }) => id) }, status: 'paid' },
    _count: true,
  });
  return {
    canEdit: mayPlatform(me.role, 'coupon.edit'),
    /** The free plan has nothing to lower. */
    plans: plans.filter(({ isDefault, retiredAt }) => !isDefault && !retiredAt),
    rows: rows.map((row) => ({
      ...row,
      used: used.find(({ couponId }) => couponId === row.id)?._count ?? 0,
      state: row.retiredAt ? 'retired' : row.endsAt <= now ? 'over' : 'open',
      plans: plans.filter(({ id }) => row.planIds.includes(id)),
    })),
  };
}
export type CouponRow = Awaited<ReturnType<typeof listCoupons>>['rows'][number];

const input = z.strictObject({
  code: z.string(),
  percent: z.number(),
  maxUses: z.number(),
  endsAt: z.date().nullable(),
  planIds: z.array(z.uuid()),
});
export const cleanCode = (typed: string): string =>
  toLatinDigits(typed).replace(/[\s-]/g, '').toUpperCase();

export async function createCoupon(
  scope: PlatformScope,
  raw: z.input<typeof input>,
  proof?: PlatformProof,
): Promise<string> {
  const me = await authorizePlatform(scope, 'coupon.edit', proof);
  const { percent, maxUses, endsAt, ...rest } = input.parse(raw);
  const { tx } = scope;
  const code = cleanCode(rest.code);
  const planIds = [...new Set(rest.planIds)];
  const between = (value: number, most: number) =>
    Number.isInteger(value) && value >= 1 && value <= most;
  // Not so short that somebody finds it by trying.
  if (!/^[A-Z0-9]{6,20}$/.test(code)) throw new AppError('coupon.code');
  if (!between(percent, 90)) throw new AppError('coupon.percent');
  if (!between(maxUses, 100_000)) throw new AppError('coupon.uses');
  if (!endsAt || endsAt <= (await databaseNow(tx))) throw new AppError('coupon.end');
  const known = await tx.plan.count({ where: { id: { in: planIds }, retiredAt: null } });
  if (known !== planIds.length) throw new AppError('coupon.plans');
  const id = crypto.randomUUID();
  const { count } = await tx.coupon.createMany({
    data: [{ id, code, percent, maxUses, endsAt, planIds, createdById: me.staffId }],
    skipDuplicates: true,
  });
  if (count === 0) throw new AppError('coupon.taken');
  await writePlatformAudit(scope, {
    action: 'coupon.create',
    targetType: 'Coupon',
    targetId: id,
    after: { code, percent, maxUses, endsAt, planIds },
  });
  return id;
}

/** Nobody can use it from now on. An open invoice keeps the price that it shows. */
export async function retireCoupon(
  scope: PlatformScope,
  id: string,
  proof?: PlatformProof,
): Promise<void> {
  await authorizePlatform(scope, 'coupon.edit', proof);
  const row = isId(id) ? await scope.tx.coupon.findUnique({ where: { id } }) : null;
  if (!row) throw new AppError('not_found');
  const { count } = await scope.tx.coupon.updateMany({
    where: { id, retiredAt: null },
    data: { retiredAt: await databaseNow(scope.tx) },
  });
  if (count === 0) throw new AppError('coupon.retired');
  await writePlatformAudit(scope, {
    action: 'coupon.retire',
    targetType: 'Coupon',
    targetId: id,
    after: { code: row.code },
  });
}
