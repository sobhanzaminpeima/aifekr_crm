import { z } from 'zod';
import { writeAudit } from '@/lib/audit';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { amount, audited, begin, code, line, look, price } from './common';
import type { Rule } from './pricing';
import { shopSetting } from './setting';

const input = z
  .strictObject({
    title: line(80),
    /** Without a code it counts by itself for every order that is large enough. */
    code: code(24).nullable(),
    kind: z.enum(['percent', 'amount']),
    value: z.bigint().positive(),
    most: z.bigint().positive().nullable().default(null),
    minOrder: amount.nullable().default(null),
    startsAt: z.date().nullable().default(null),
    endsAt: z.date().nullable().default(null),
    uses: z.int().min(1).max(1_000_000).nullable().default(null),
  })
  .refine(({ kind, value }) => kind === 'amount' || value <= 10_000n)
  .refine(({ startsAt, endsAt }) => !startsAt || !endsAt || endsAt > startsAt);

export async function addDiscount(scope: TenantScope, raw: z.input<typeof input>) {
  await begin(scope, 'price.change');
  const data = input.parse(raw);
  const { tx, businessId } = scope;
  const { currency } = await shopSetting(scope);
  if (data.kind === 'amount') price(data.value, currency);
  if (data.most !== null) price(data.most, currency);
  if (data.minOrder !== null) price(data.minOrder, currency);
  if (data.code && (await tx.discount.count({ where: { code: data.code } })))
    throw new AppError('shop.code_taken');
  const { id } = await tx.discount.create({
    data: { ...data, businessId, currency },
    select: { id: true },
  });
  await writeAudit(scope, {
    action: 'discount.create',
    targetType: 'Discount',
    targetId: id,
    after: {
      title: data.title,
      kind: data.kind,
      value: data.kind === 'amount' ? audited(data.value, currency) : Number(data.value) / 100,
      uses: data.uses,
    },
  });
  return id;
}

const change = z.strictObject({
  id: z.uuid(),
  version: z.int().positive(),
  enabled: z.boolean(),
});
/** Its amount never changes: whoever has seen a code keeps what it said. Off, and make a new one. */
export async function switchDiscount(scope: TenantScope, raw: z.input<typeof change>) {
  await begin(scope, 'price.change');
  const { id, version, enabled } = change.parse(raw);
  const { count } = await scope.tx.discount.updateMany({
    where: { id, version, deletedAt: null },
    data: { enabled, version: { increment: 1 } },
  });
  if (!count) throw new AppError('crm.conflict');
  await writeAudit(scope, {
    action: enabled ? 'discount.on' : 'discount.off',
    targetType: 'Discount',
    targetId: id,
  });
}

export async function discounts(scope: TenantScope) {
  await look(scope, 'price.change');
  return scope.tx.discount.findMany({
    where: { deletedAt: null },
    orderBy: { id: 'desc' },
    take: 200,
  });
}

export type FoundRule = Rule & { id: string; title: string; code: string | null };
export type CodeProblem = 'unknown' | 'early' | 'ended' | 'used_up';

/**
 * What can count for an order now: every discount without a code, and the one with this code. A
 * wrong code says why, except that codes of others are never confirmed: off and unknown are the same.
 */
export async function rulesFor(
  { tx }: TenantScope,
  typed: string | null,
  currency: string,
): Promise<{ rules: FoundRule[]; problem: CodeProblem | null }> {
  const wanted = typed ? code(24).safeParse(typed).data : undefined;
  const now = await databaseNow(tx);
  const found = await tx.discount.findMany({
    where: {
      currency,
      deletedAt: null,
      enabled: true,
      OR: [{ code: null }, ...(wanted ? [{ code: wanted }] : [])],
    },
    orderBy: { id: 'asc' },
  });
  const why = (one: (typeof found)[number]): CodeProblem | null =>
    one.startsAt && one.startsAt > now
      ? 'early'
      : one.endsAt && one.endsAt <= now
        ? 'ended'
        : one.uses !== null && one.used >= one.uses
          ? 'used_up'
          : null;
  const own = wanted && found.find((one) => one.code === wanted);
  return {
    rules: found
      .filter((one) => why(one) === null)
      .map(({ id, title, kind, value, most, minOrder, ...one }) => ({
        id,
        title,
        code: one.code,
        kind: kind === 'percent' ? 'percent' : 'amount',
        value,
        most,
        minOrder,
      })),
    problem: typed ? (own ? why(own) : 'unknown') : null,
  };
}

/** Counts one use, when there is one left. Two buyers cannot both take the last one. */
export async function takeUse({ tx }: TenantScope, id: string): Promise<void> {
  const count = await tx.$executeRaw`
    update "Discount" set "used" = "used" + 1, "updatedAt" = now()
    where "id" = ${id}::uuid and "enabled" and "deletedAt" is null
      and ("uses" is null or "used" < "uses")
      and ("startsAt" is null or "startsAt" <= now()) and ("endsAt" is null or "endsAt" > now())`;
  if (count !== 1) throw new AppError('shop.discount_gone');
}
/** The order was not bought. The caller makes sure that it happens once for each order. */
export async function giveUseBack({ tx }: TenantScope, id: string): Promise<void> {
  await tx.$executeRaw`
    update "Discount" set "used" = "used" - 1, "updatedAt" = now()
    where "id" = ${id}::uuid and "used" > 0`;
}
