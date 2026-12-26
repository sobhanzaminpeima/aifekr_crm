import { z } from 'zod';
import { allows, grantOf, type Grant } from '@/lib/access';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { addDays, FIRST_DAY, LAST_DAY, rangeInstants, type Day } from '@/lib/time';
import { currencyOf, look } from './common';
import { shopSetting } from './setting';

// What the shop has sold. A sale counts on the day when the order was confirmed, and not at all when
// it was cancelled later. What was sold and what came back are two numbers: a return today does not
// change the sales of last month.

const MAX_DAYS = 366;
const day = z.iso
  .date()
  .refine((text) => text >= FIRST_DAY && text <= LAST_DAY)
  .transform((text) => text as Day);
const period = z.strictObject({ from: day, to: day, zone: z.string().min(1).max(64) });

type Sums = { orders: number; amount: bigint };
export type SalesReport = Awaited<ReturnType<typeof salesReport>>;

export async function salesReport(scope: TenantScope, raw: z.input<typeof period>) {
  const { access, grant } = await look(scope, 'report.sales');
  const { from, to, zone } = period.parse(raw);
  const { tx } = scope;
  const days: Day[] = [];
  for (let one = from; one <= to && days.length <= MAX_DAYS; one = addDays(one, 1)) days.push(one);
  if (!days.length || days.length > MAX_DAYS) throw new AppError('shop.invalid');
  const range = rangeInstants({ from, to }, zone);
  const currency = currencyOf((await shopSetting(scope)).currency);
  // Whoever may see the money of the business sees the margin of the same orders.
  const finance = allows(access, 'report.finance') ? grantOf(access, 'report.finance') : null;
  const limits = ({ branches, owner }: Grant) => ({
    all: branches === 'all',
    branches: branches === 'all' ? [] : [...branches],
    owner,
  });
  const sales = limits(grant);

  const perDay = await tx.$queryRaw<({ day: string } & Sums)[]>`
    select to_char(o."confirmedAt" at time zone ${zone}, 'YYYY-MM-DD') as "day",
      count(*)::int as "orders", coalesce(sum(o."total" - o."shipping"), 0)::bigint as "amount"
    from "Order" o
    where o."confirmedAt" >= ${range.from} and o."confirmedAt" < ${range.until}
      and o."status" <> 'cancelled' and o."currency" = ${currency}
      and (${sales.all} or o."branchId" = any(${sales.branches}::uuid[]))
      and (${sales.owner}::uuid is null or o."ownerId" = ${sales.owner}::uuid)
    group by 1`;
  const channels = await tx.$queryRaw<({ channel: string } & Sums)[]>`
    select o."channel", count(*)::int as "orders",
      coalesce(sum(o."total" - o."shipping"), 0)::bigint as "amount"
    from "Order" o
    where o."confirmedAt" >= ${range.from} and o."confirmedAt" < ${range.until}
      and o."status" <> 'cancelled' and o."currency" = ${currency}
      and (${sales.all} or o."branchId" = any(${sales.branches}::uuid[]))
      and (${sales.owner}::uuid is null or o."ownerId" = ${sales.owner}::uuid)
    group by 1 order by 3 desc, 1`;
  const best = await tx.$queryRaw<
    { productId: string; name: string; quantity: number; amount: bigint }[]
  >`
    select p."id"::text as "productId", p."name", sum(l."quantity")::int as "quantity",
      sum(l."total")::bigint as "amount"
    from "Order" o
      join "OrderLine" l on l."businessId" = o."businessId" and l."orderId" = o."id"
      join "ProductVariant" v on v."businessId" = l."businessId" and v."id" = l."variantId"
      join "Product" p on p."businessId" = v."businessId" and p."id" = v."productId"
    where o."confirmedAt" >= ${range.from} and o."confirmedAt" < ${range.until}
      and o."status" <> 'cancelled' and o."currency" = ${currency}
      and (${sales.all} or o."branchId" = any(${sales.branches}::uuid[]))
      and (${sales.owner}::uuid is null or o."ownerId" = ${sales.owner}::uuid)
    group by 1, 2 order by 4 desc, 3 desc, 1 limit 10`;
  const [returns] = await tx.$queryRaw<({ pieces: number } & Sums)[]>`
    select count(distinct r."orderId")::int as "orders", coalesce(sum(r."amount"), 0)::bigint as "amount",
      coalesce(sum((select sum(x."quantity") from "OrderReturnLine" x
        where x."businessId" = r."businessId" and x."returnId" = r."id")), 0)::int as "pieces"
    from "OrderReturn" r
      join "Order" o on o."businessId" = r."businessId" and o."id" = r."orderId"
    where r."createdAt" >= ${range.from} and r."createdAt" < ${range.until}
      and o."currency" = ${currency}
      and (${sales.all} or o."branchId" = any(${sales.branches}::uuid[]))
      and (${sales.owner}::uuid is null or o."ownerId" = ${sales.owner}::uuid)`;

  const found = new Map(perDay.map((one) => [one.day, one]));
  const points = days.map((one) => ({
    day: one,
    orders: found.get(one)?.orders ?? 0,
    amount: found.get(one)?.amount ?? 0n,
  }));
  return {
    currency,
    days: points,
    orders: points.reduce((sum, one) => sum + one.orders, 0),
    amount: points.reduce((sum, one) => sum + one.amount, 0n),
    channels,
    best,
    returns: returns ?? { orders: 0, amount: 0n, pieces: 0 },
    margin: finance ? await margin(scope, { range, currency, limits: limits(finance) }) : null,
  };
}

/**
 * What was earned with the same orders: without tax and shipping, less what the goods had cost, and
 * without the pieces that came back. Broken pieces that came back stay a cost. Goods whose cost
 * nobody has written down are left out and counted, so that the number does not look too good.
 */
async function margin(
  { tx }: TenantScope,
  {
    range,
    currency,
    limits,
  }: {
    range: { from: Date; until: Date };
    currency: string;
    limits: { all: boolean; branches: string[]; owner: string | null };
  },
) {
  const [row] = await tx.$queryRaw<{ amount: bigint; revenue: bigint; unknown: number }[]>`
    select
      coalesce(round(sum(case when l."unitCost" > 0 then
        (l."total" - l."tax")::numeric * (l."quantity" - l."returned") / l."quantity"
          - l."unitCost"::numeric * (l."quantity" - coalesce(b."restocked", 0)) end)), 0)::bigint as "amount",
      coalesce(round(sum(case when l."unitCost" > 0 then
        (l."total" - l."tax")::numeric * (l."quantity" - l."returned") / l."quantity" end)), 0)::bigint
        as "revenue",
      count(*) filter (where coalesce(l."unitCost", 0) = 0)::int as "unknown"
    from "Order" o
      join "OrderLine" l on l."businessId" = o."businessId" and l."orderId" = o."id"
      left join lateral (
        select sum(x."quantity") as "restocked" from "OrderReturnLine" x
          join "OrderReturn" r on r."businessId" = x."businessId" and r."id" = x."returnId"
        where x."businessId" = l."businessId" and x."lineId" = l."id" and r."restocked"
      ) b on true
    where o."confirmedAt" >= ${range.from} and o."confirmedAt" < ${range.until}
      and o."status" <> 'cancelled' and o."currency" = ${currency}
      and (${limits.all} or o."branchId" = any(${limits.branches}::uuid[]))
      and (${limits.owner}::uuid is null or o."ownerId" = ${limits.owner}::uuid)`;
  return row ?? { amount: 0n, revenue: 0n, unknown: 0 };
}
