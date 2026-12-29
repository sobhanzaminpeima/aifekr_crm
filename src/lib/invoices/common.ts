import { z } from 'zod';
import type { Action, Grant } from '@/lib/access';
import { requireModule } from '@/lib/business/modules';
import { databaseNow, Prisma, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { parsePhone } from '@/lib/phone';
import { zoneOf } from '@/lib/pilot/journeys';
import { line, lines, mayBeLine } from '@/lib/shop/common';
import { startReading, startWork } from '@/lib/staff/work';
import { toLatinDigits } from '@/lib/text/digits';
import { dayIn, isDay, partsOf, type Calendar, type Day } from '@/lib/time';

/** Every change of a person: the right, the lock of the business, and the module. */
export async function begin(scope: TenantScope, action: Action) {
  const found = await startWork(scope, action);
  await requireModule(scope, 'invoices');
  return found;
}
/** Every page and every list. */
export async function look(scope: TenantScope, action: Action) {
  const found = await startReading(scope, action);
  await requireModule(scope, 'invoices');
  return found;
}

export const revision = z.strictObject({ id: z.uuid(), version: z.int().positive() });
export const day = z.string().refine(isDay);
export const dateOf = (value: string): Date => new Date(value);
export const dayOf = (value: Date): Day => value.toISOString().slice(0, 10) as Day;
export const mayBeDay = (value: Date | null): Day | null => value && dayOf(value);

/** The day and the calendar of a business. */
export async function todayOf(scope: TenantScope) {
  const { zone, region } = await zoneOf(scope);
  const calendar: Calendar = region === 'iran' ? 'jalali' : 'gregorian';
  const today = dayIn(await databaseNow(scope.tx), zone);
  return { today, zone, region, calendar, year: partsOf(today, calendar).year };
}

const digits = (max: number) =>
  z
    .string()
    .max(max * 4)
    .transform((text) => toLatinDigits(text).replace(/[\s-]/g, ''))
    .pipe(z.string().regex(new RegExp(`^[\\dA-Za-z]{0,${max}}$`)));
/** Who pays, as it stands on the paper. Later changes of the customer do not reach it. */
export const party = z.strictObject({
  name: line(200),
  phone: z
    .string()
    .max(64)
    .transform((text, context) => {
      if (!text.trim()) return '';
      const read = parsePhone(text);
      if (read.ok) return read.e164;
      context.addIssue({ code: 'custom', message: 'phone' });
      return z.NEVER;
    })
    .default(''),
  nationalId: digits(16).default(''),
  economicCode: digits(16).default(''),
  address: lines(500).default(''),
  postalCode: digits(12).default(''),
});
export type Party = z.output<typeof party>;
/** What the database gives back. It was checked when it was written. */
export const partyOf = (json: unknown): Party =>
  z
    .object({
      name: z.string(),
      phone: z.string(),
      nationalId: z.string(),
      economicCode: z.string(),
      address: z.string(),
      postalCode: z.string(),
    })
    .parse(json);

export const goods = z
  .array(
    z.strictObject({
      title: line(300),
      /** The goods of the shop that this line is about. Needed to make an order of a quote. */
      variantId: z.uuid().nullable().default(null),
      unit: mayBeLine(30).default(''),
      quantity: z.int().min(1).max(999_999),
      unitPrice: z.bigint().nonnegative(),
      taxRate: z.int().min(0).max(10_000).default(0),
      taxIncluded: z.boolean().default(false),
    }),
  )
  .min(1)
  .max(100);
export const handRule = z
  .strictObject({ kind: z.enum(['percent', 'amount']), value: z.bigint().positive() })
  .refine(({ kind, value }) => kind === 'amount' || value <= 10_000n)
  .nullable();

export type Subject = 'invoice' | 'quote' | 'cheque' | 'contract' | 'deposit';
export async function note(
  { tx, businessId, actor }: TenantScope,
  subject: Subject,
  subjectId: string,
  kind: string,
  data: Prisma.InputJsonObject = {},
): Promise<void> {
  await tx.moneyEvent.createMany({
    data: [
      { businessId, subject, subjectId, kind, data, actorType: actor.type, actorId: actor.id },
    ],
  });
}
export const historyOf = ({ tx }: TenantScope, subject: Subject, subjectId: string) =>
  tx.moneyEvent.findMany({
    where: { subject, subjectId },
    orderBy: { id: 'desc' },
    take: 50,
    select: { id: true, kind: true, data: true, createdAt: true, actorType: true },
  });

/** The limits of a permission, for a query that only SQL can say. */
export const within = ({ branches, owner }: Grant, table: string) => {
  const column = (name: string) => Prisma.raw(`${table}."${name}"`);
  return Prisma.sql`${
    branches === 'all'
      ? Prisma.sql`true`
      : Prisma.sql`${column('branchId')} = any(${[...branches]}::uuid[])`
  } and ${owner === null ? Prisma.sql`true` : Prisma.sql`${column('ownerId')} = ${owner}::uuid`}`;
};

/** A customer to write a paper for: only the name, because an accountant sees no customer files. */
export async function payer(scope: TenantScope, grant: Grant, id: string) {
  const row = await scope.tx.contact.findFirst({
    where: { id: z.uuid().parse(id), deletedAt: null },
    select: { id: true, branchId: true, ownerId: true, name: true, mergedIntoId: true },
  });
  if (!row) throw new AppError('not_found');
  if (row.mergedIntoId) return payerRow(scope, grant, row.mergedIntoId);
  return allowed(grant, row);
}
async function payerRow(scope: TenantScope, grant: Grant, id: string) {
  const row = await scope.tx.contact.findFirst({
    where: { id, deletedAt: null, mergedIntoId: null },
    select: { id: true, branchId: true, ownerId: true, name: true },
  });
  if (!row) throw new AppError('not_found');
  return allowed(grant, row);
}
function allowed<Row extends { branchId: string; ownerId: string }>(grant: Grant, row: Row): Row {
  const isHere = grant.branches === 'all' || grant.branches.includes(row.branchId);
  if (!isHere || (grant.owner !== null && grant.owner !== row.ownerId))
    throw new AppError('not_found');
  return row;
}
