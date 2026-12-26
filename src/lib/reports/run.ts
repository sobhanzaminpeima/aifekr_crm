import type { Grant } from '@/lib/access';
import { accessOf, allows } from '@/lib/access';
import { requireModule } from '@/lib/business/modules';
import { databaseNow, Prisma, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { within } from '@/lib/invoices/common';
import { OWING } from '@/lib/invoices/invoices';
import { zoneOf } from '@/lib/pilot/journeys';
import { modulesOn } from '@/lib/business/modules';
import { startReading } from '@/lib/staff/work';
import {
  dayIn,
  namedRange,
  partsOf,
  rangeInstants,
  type Calendar,
  type Day,
  type DayRange,
} from '@/lib/time';
import { DATASETS, isMoney, spec as specSchema, type By, type Dataset, type Spec } from './spec';

const { sql, empty } = Prisma;
type Sql = Prisma.Sql;

type Source = {
  from: Sql;
  /** What always counts, such as "not cancelled". */
  where: Sql;
  /** An instant. A date has its own column, because it has no time zone. */
  time?: Sql;
  date?: Sql;
  currency?: Sql;
  amount?: Sql;
  pieces?: Sql;
  open?: Sql;
  /** The table whose branch and owner limit the person. */
  scope: string;
  by: Partial<Record<By, { key: Sql; label?: Sql }>>;
};

const person = (column: Sql) => ({
  key: sql`${column}::text`,
  label: sql`max((select u."name" from "User" u where u."id" = ${column}))`,
});
const place = (column: Sql) => ({
  key: sql`${column}::text`,
  label: sql`max((select b."name" from "Branch" b where b."id" = ${column}))`,
});

/** Every table and column that a report can reach. */
const SOURCES: Record<Dataset, Source> = {
  orders: {
    from: sql`"Order" x`,
    where: sql`x."status" <> 'cancelled' and x."confirmedAt" is not null`,
    time: sql`x."confirmedAt"`,
    currency: sql`x."currency"`,
    amount: sql`x."total" - x."shipping"`,
    scope: 'x',
    by: {
      branch: place(sql`x."branchId"`),
      owner: person(sql`x."ownerId"`),
      channel: { key: sql`x."channel"` },
      state: { key: sql`x."status"` },
    },
  },
  goods: {
    from: sql`"Order" x
      join "OrderLine" l on l."businessId" = x."businessId" and l."orderId" = x."id"
      join "ProductVariant" v on v."businessId" = l."businessId" and v."id" = l."variantId"
      join "Product" p on p."businessId" = v."businessId" and p."id" = v."productId"`,
    where: sql`x."status" <> 'cancelled' and x."confirmedAt" is not null`,
    time: sql`x."confirmedAt"`,
    currency: sql`x."currency"`,
    amount: sql`l."total"`,
    pieces: sql`l."quantity"`,
    scope: 'x',
    by: {
      product: { key: sql`p."id"::text`, label: sql`max(p."name")` },
      branch: place(sql`x."branchId"`),
      owner: person(sql`x."ownerId"`),
    },
  },
  deals: {
    from: sql`"Deal" x join "PipelineStage" g on g."businessId" = x."businessId" and g."id" = x."stageId"`,
    where: sql`x."deletedAt" is null`,
    time: sql`x."createdAt"`,
    currency: sql`x."currency"`,
    amount: sql`x."value"`,
    scope: 'x',
    by: {
      stage: { key: sql`g."id"::text`, label: sql`max(g."name")` },
      result: { key: sql`g."state"::text` },
      branch: place(sql`x."branchId"`),
      owner: person(sql`x."ownerId"`),
    },
  },
  // A deal counts on the day when it was won the last time, and only while it is won.
  won: {
    from: sql`"Deal" x join "PipelineStage" g on g."businessId" = x."businessId" and g."id" = x."stageId"
      join lateral (select max(h."createdAt") as at from "DealHistory" h
        where h."businessId" = x."businessId" and h."dealId" = x."id" and h."stageId" = x."stageId") w on true`,
    where: sql`x."deletedAt" is null and g."state" = 'won'`,
    time: sql`w.at`,
    currency: sql`x."currency"`,
    amount: sql`x."value"`,
    scope: 'x',
    by: { branch: place(sql`x."branchId"`), owner: person(sql`x."ownerId"`) },
  },
  invoices: {
    from: sql`"Invoice" i`,
    where: sql`i."kind" = 'invoice' and i."status" = 'issued'`,
    date: sql`i."issuedOn"`,
    currency: sql`i."currency"`,
    amount: sql`i."total" - i."credited"`,
    open: sql`greatest(${OWING}, 0)`,
    scope: 'i',
    by: {
      branch: place(sql`i."branchId"`),
      customer: {
        key: sql`coalesce(i."contactId"::text, i."buyer"->>'name')`,
        label: sql`max(i."buyer"->>'name')`,
      },
    },
  },
  payments: {
    from: sql`(select p.*, coalesce(o."branchId", n."branchId") as "branchId",
        coalesce(o."ownerId", n."ownerId") as "ownerId"
      from "Payment" p
      left join "Order" o on o."businessId" = p."businessId" and o."id" = p."orderId"
      left join "Invoice" n on n."businessId" = p."businessId" and n."id" = p."invoiceId") x`,
    where: sql`x."status" = 'verified'`,
    time: sql`x."verifiedAt"`,
    currency: sql`x."currency"`,
    amount: sql`x."amount"`,
    scope: 'x',
    by: { method: { key: sql`x."method"` }, branch: place(sql`x."branchId"`) },
  },
  customers: {
    from: sql`"Contact" x`,
    where: sql`x."deletedAt" is null and x."mergedIntoId" is null`,
    time: sql`x."createdAt"`,
    scope: 'x',
    by: {
      source: { key: sql`x."source"` },
      branch: place(sql`x."branchId"`),
      owner: person(sql`x."ownerId"`),
    },
  },
  tasks: {
    from: sql`"Task" x`,
    where: sql`x."deletedAt" is null`,
    time: sql`x."dueAt"`,
    scope: 'x',
    by: {
      progress: {
        key: sql`case when x."completedAt" is not null then 'done'
          when x."dueAt" < now() then 'late' else 'open' end`,
      },
      branch: place(sql`x."branchId"`),
      owner: person(sql`x."ownerId"`),
    },
  },
  messages: {
    from: sql`"InboxMessage" m join "Conversation" x
      on x."businessId" = m."businessId" and x."id" = m."conversationId"`,
    where: sql`m."deletedAt" is null and x."deletedAt" is null and m."direction" in ('in', 'out')`,
    time: sql`m."createdAt"`,
    scope: 'x',
    by: {
      direction: { key: sql`m."direction"` },
      branch: place(sql`x."branchId"`),
      owner: person(sql`x."ownerId"`),
    },
  },
};

export type ReportRow = { key: string; label: string | null; value: bigint };
export type Report = Awaited<ReturnType<typeof runReport>>;

export const checkSpec = (raw: unknown): Spec => {
  const read = specSchema.safeParse(raw);
  if (!read.success) throw new AppError('report.spec');
  return read.data;
};

/** The datasets that this person may use in this business now. */
export async function datasetsFor(s: TenantScope): Promise<Dataset[]> {
  const access = await accessOf(s);
  const on = await modulesOn(s);
  return (Object.keys(DATASETS) as Dataset[]).filter((name) => {
    const { right, module } = DATASETS[name];
    return allows(access, right) && (module === null || on.has(module));
  });
}

export async function placeAndDay(s: TenantScope) {
  const { zone, region } = await zoneOf(s);
  const calendar: Calendar = region === 'iran' ? 'jalali' : 'gregorian';
  const today = dayIn(await databaseNow(s.tx), zone);
  return { zone, region, calendar, today };
}
export const daysOf = (
  { range }: Pick<Spec, 'range'>,
  { today, calendar, region }: { today: Day; calendar: Calendar; region: string },
): DayRange =>
  typeof range === 'string' ? namedRange(range, today, calendar, region === 'iran' ? 0 : 2) : range;

const MAX_ROWS = 100;
/** The numbers of a description. The total is asked for by itself, not added up from the rows. */
export async function runReport(s: TenantScope, raw: unknown) {
  const spec = checkSpec(raw);
  const { right, module } = DATASETS[spec.dataset];
  const { grant } = await startReading(s, right);
  if (module) await requireModule(s, module);
  const where = await placeAndDay(s);
  const days = daysOf(spec, where);
  const source = SOURCES[spec.dataset];
  const currency = where.region === 'iran' ? 'IRR' : 'USD';
  const conditions = filter(s, source, spec, grant, days, where.zone, currency);

  const count = sql`count(*)::bigint`;
  const value =
    spec.measure === 'count'
      ? count
      : sql`coalesce(sum(${
          spec.measure === 'pieces'
            ? source.pieces!
            : spec.measure === 'open'
              ? source.open!
              : source.amount!
        }), 0)::bigint`;
  type Sums = { value: bigint; count: bigint };
  const [total] = await s.tx.$queryRaw<[Sums]>`
    select ${value} as value, ${count} as count from ${source.from} where ${conditions}`;

  const isTime = spec.by === 'day' || spec.by === 'month';
  const localDay = source.date
    ? sql`to_char(${source.date}, 'YYYY-MM-DD')`
    : sql`to_char(${source.time!} at time zone ${where.zone}::text, 'YYYY-MM-DD')`;
  const by = isTime ? { key: localDay } : source.by[spec.by]!;
  const found = await s.tx.$queryRaw<(Sums & { key: string; label: string | null })[]>`
    select key, ${'label' in by && by.label ? sql`max(label)` : sql`null::text`} as label,
      sum(value)::bigint as value, sum(count)::bigint as count
    from (select ${by.key} as key, ${'label' in by && by.label ? by.label : sql`null::text`} as label,
        ${value} as value, ${count} as count
      from ${source.from} where ${conditions} group by 1) t
    group by key order by ${isTime ? sql`key` : sql`sum(value) desc, key`}`;

  const grouped = spec.by === 'month' ? byMonth(found, where.calendar) : found;
  const shown = (one: Sums) =>
    spec.measure !== 'average' ? one.value : one.count > 0n ? one.value / one.count : 0n;
  const rows: ReportRow[] = grouped.map(({ key, label, ...sums }) => ({
    key: key ?? '',
    label,
    value: shown(sums),
  }));
  return {
    spec,
    days,
    zone: where.zone,
    calendar: where.calendar,
    currency: isMoney(spec.measure) ? (currency as 'IRR' | 'USD') : null,
    total: shown(total),
    /** How many things were counted. */
    counted: total.count,
    rows: isTime ? rows : rows.slice(0, MAX_ROWS),
    /** So many rows are not shown. The total has them. */
    more: isTime ? 0 : Math.max(0, rows.length - MAX_ROWS),
  };
}

function filter(
  s: TenantScope,
  source: Source,
  spec: Spec,
  grant: Grant,
  days: DayRange,
  zone: string,
  currency: string,
): Sql {
  const column = (name: string) => Prisma.raw(`${source.scope}."${name}"`);
  const { from, until } = rangeInstants(days, zone);
  const time = source.date
    ? sql`${source.date} between ${days.from}::date and ${days.to}::date`
    : sql`${source.time!} >= ${from} and ${source.time!} < ${until}`;
  return sql`${column('businessId')} = ${s.businessId}::uuid and ${source.where} and ${time}
    and ${within(grant, source.scope)}
    ${isMoney(spec.measure) && source.currency ? sql`and ${source.currency} = ${currency}` : empty}
    ${spec.branchId ? sql`and ${column('branchId')} = ${spec.branchId}::uuid` : empty}
    ${spec.ownerId ? sql`and ${column('ownerId')} = ${spec.ownerId}::uuid` : empty}`;
}

/** The months of the calendar of the business. PostgreSQL knows no Jalali month. */
function byMonth<Row extends { key: string; value: bigint; count: bigint }>(
  rows: Row[],
  calendar: Calendar,
): Row[] {
  const months = new Map<string, Row>();
  for (const row of rows) {
    const { year, month } = partsOf(row.key as Day, calendar);
    const key = `${year}-${String(month).padStart(2, '0')}`;
    const was = months.get(key);
    months.set(
      key,
      was
        ? { ...was, value: was.value + row.value, count: was.count + row.count }
        : { ...row, key },
    );
  }
  return [...months.values()];
}
