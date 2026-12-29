import { z } from 'zod';
import { accessOf, allows, type Grant } from '@/lib/access';
import { limitTo } from '@/lib/access/records';
import { raiseAlert } from '@/lib/alerts';
import { writeAudit } from '@/lib/audit';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { within } from '@/lib/invoices/common';
import { startReading, startWork } from '@/lib/staff/work';
import { isDay, periodDays, rangeInstants, addDays, type Day } from '@/lib/time';
import { placeAndDay } from './run';

// What a business wants to sell in a month: all together, a branch, or one person. What was reached
// is never stored; it is asked for each time.

const input = z.strictObject({
  month: z.string().refine(isDay),
  branchId: z.uuid().nullable(),
  memberId: z.uuid().nullable(),
  amount: z
    .bigint()
    .positive()
    .max(10n ** 17n),
});
const EVERYBODY: Pick<Grant, 'branches' | 'owner'> = { branches: 'all', owner: null };

/**
 * Orders that were confirmed, without shipping and without what came back, and invoices without an
 * order less their credit notes. So nothing counts twice.
 */
export async function soldIn(
  s: TenantScope,
  { from, to }: { from: Day; to: Day },
  { branchId, memberId }: { branchId: string | null; memberId: string | null },
  grant: Pick<Grant, 'branches' | 'owner'> = EVERYBODY,
): Promise<bigint> {
  const { zone, region } = await placeAndDay(s);
  const range = rangeInstants({ from, to }, zone);
  const currency = region === 'iran' ? 'IRR' : 'USD';
  const may = within(grant as Grant, 'x');
  const [row] = await s.tx.$queryRaw<[{ sold: bigint }]>`
    select (
      coalesce((select sum(x."total" - x."shipping") from "Order" x
        where x."businessId" = ${s.businessId}::uuid and x."status" <> 'cancelled'
          and x."confirmedAt" >= ${range.from} and x."confirmedAt" < ${range.until}
          and x."currency" = ${currency} and ${may}
          and (${branchId}::uuid is null or x."branchId" = ${branchId}::uuid)
          and (${memberId}::uuid is null or x."ownerId" = ${memberId}::uuid)), 0)
      - coalesce((select sum(r."amount") from "OrderReturn" r
          join "Order" x on x."businessId" = r."businessId" and x."id" = r."orderId"
        where x."businessId" = ${s.businessId}::uuid and x."status" <> 'cancelled'
          and r."createdAt" >= ${range.from} and r."createdAt" < ${range.until}
          and x."currency" = ${currency} and ${may}
          and (${branchId}::uuid is null or x."branchId" = ${branchId}::uuid)
          and (${memberId}::uuid is null or x."ownerId" = ${memberId}::uuid)), 0)
      + coalesce((select sum(case when x."kind" = 'invoice' then 1 else -1 end * (x."total" - x."shipping"))
        from "Invoice" x
        where x."businessId" = ${s.businessId}::uuid and x."status" = 'issued' and x."orderId" is null
          and not exists (select from "Invoice" z where z."businessId" = x."businessId"
            and z."id" = x."sourceId" and z."orderId" is not null)
          and x."issuedOn" between ${from}::date and ${to}::date
          and x."currency" = ${currency} and ${may}
          and (${branchId}::uuid is null or x."branchId" = ${branchId}::uuid)
          and (${memberId}::uuid is null or x."ownerId" = ${memberId}::uuid)), 0)
    )::bigint as sold`;
  return row.sold;
}

const monthOf = (day: Day, calendar: Parameters<typeof periodDays>[2]) => {
  const { from, next } = periodDays(day, 'month', calendar);
  return { from, to: addDays(next, -1) };
};

/** Sets or replaces the target of a month. */
export async function setTarget(s: TenantScope, raw: z.input<typeof input>) {
  const { grant } = await startWork(s, 'report.sales');
  // Nobody sets the target of the whole business who sees only a part of it.
  if (grant.branches !== 'all' || grant.owner !== null) throw new AppError('access.denied');
  const read = input.safeParse(raw);
  if (!read.success || (read.data.branchId && read.data.memberId))
    throw new AppError('target.content');
  const { branchId, memberId, amount } = read.data;
  const { calendar, region } = await placeAndDay(s);
  const month = monthOf(read.data.month as Day, calendar).from;
  if (
    (branchId && !(await s.tx.branch.count({ where: { id: branchId, deletedAt: null } }))) ||
    (memberId && !(await s.tx.membership.count({ where: { userId: memberId, status: 'active' } })))
  )
    throw new AppError('not_found');
  const key = memberId ?? branchId ?? 'all';
  const fields = {
    amount,
    currency: region === 'iran' ? 'IRR' : 'USD',
    deletedAt: null,
    reachedAt: null,
  };
  const row = await s.tx.salesTarget.upsert({
    where: { businessId_month_key: { businessId: s.businessId, month: new Date(month), key } },
    create: {
      ...fields,
      businessId: s.businessId,
      branchId,
      memberId,
      key,
      month: new Date(month),
    },
    update: { ...fields, version: { increment: 1 } },
  });
  await writeAudit(s, {
    action: 'target.set',
    targetType: 'SalesTarget',
    targetId: row.id,
    after: { month, key, amount: String(amount) },
  });
}

export async function removeTarget(s: TenantScope, id: string) {
  const { grant } = await startWork(s, 'report.sales');
  if (grant.branches !== 'all' || grant.owner !== null) throw new AppError('access.denied');
  const { count } = await s.tx.salesTarget.updateMany({
    where: { id: z.uuid().parse(id), deletedAt: null },
    data: { deletedAt: await databaseNow(s.tx), version: { increment: 1 } },
  });
  if (!count) throw new AppError('not_found');
  await writeAudit(s, { action: 'target.delete', targetType: 'SalesTarget', targetId: id });
}

/** The targets of the month of this day that the person may see, with what was reached. */
export async function targetsOf(s: TenantScope, day?: Day) {
  const access = await accessOf(s);
  // A seller who may see no report still sees the own target and what the own sales come to.
  const { grant } = allows(access, 'report.sales')
    ? await startReading(s, 'report.sales')
    : {
        grant: {
          ...(await startReading(s, 'deal.view')).grant,
          owner: s.actor.id,
        },
      };
  const { calendar, today } = await placeAndDay(s);
  const month = monthOf(day ?? today, calendar);
  const rows = await s.tx.salesTarget.findMany({
    where: {
      deletedAt: null,
      month: new Date(month.from),
      // A seller sees the own target, a branch manager those of the branch.
      ...(grant.branches === 'all' && grant.owner === null
        ? {}
        : grant.owner !== null
          ? { memberId: grant.owner }
          : limitTo(grant)),
    },
    include: {
      branch: { select: { name: true } },
      member: { select: { user: { select: { name: true } } } },
    },
    orderBy: { id: 'asc' },
  });
  const found = [];
  for (const row of rows) found.push({ ...row, sold: await soldIn(s, month, row, grant) });
  return {
    month,
    canSet: grant.branches === 'all' && grant.owner === null,
    rows: found,
  };
}

/** Once a day: whoever has reached a target hears of it, once. */
export async function targetDay(s: TenantScope): Promise<void> {
  const { calendar, today } = await placeAndDay(s);
  const month = monthOf(today, calendar);
  const rows = await s.tx.salesTarget.findMany({
    where: { deletedAt: null, reachedAt: null, month: new Date(month.from) },
  });
  if (!rows.length) return;
  const owners = await s.tx.membership.findMany({
    where: { status: 'active', role: 'owner' },
    select: { userId: true },
  });
  for (const row of rows) {
    if ((await soldIn(s, month, row)) < row.amount) continue;
    await s.tx.salesTarget.update({
      where: { id: row.id },
      data: { reachedAt: await databaseNow(s.tx), version: { increment: 1 } },
    });
    for (const userId of new Set([
      ...(row.memberId ? [row.memberId] : []),
      ...owners.map((one) => one.userId),
    ]))
      await raiseAlert(s, userId, 'target_reached', {});
  }
}
