import { z } from 'zod';
import { limitTo, onlyAllowed } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { audited, currencyOf, line, lines, price } from '@/lib/shop/common';
import { toLatinDigits } from '@/lib/text/digits';
import {
  begin,
  dateOf,
  day,
  dayOf,
  look,
  mayBeDay,
  note,
  payer,
  revision,
  todayOf,
  within,
} from './common';
import { takeForInvoice } from './money';
import { moneySetting } from './setting';
import { tellOwner } from './settle';

export const CHEQUE_STATUSES = ['pending', 'deposited', 'cleared', 'bounced', 'returned'] as const;
export type ChequeStatus = (typeof CHEQUE_STATUSES)[number];
/** Where a cheque can go from here. What is cleared or given back stays so. */
export const CHEQUE_WAYS: Record<ChequeStatus, readonly ChequeStatus[]> = {
  pending: ['deposited', 'cleared', 'returned'],
  deposited: ['cleared', 'bounced'],
  bounced: ['deposited', 'cleared', 'returned'],
  cleared: [],
  returned: [],
};
const statusOf = (text: string) => z.enum(CHEQUE_STATUSES).parse(text);

const digits = (text: string) => toLatinDigits(text).replace(/[\s-]/g, '');
const newCheque = z.strictObject({
  direction: z.enum(['received', 'issued']),
  number: z
    .string()
    .max(80)
    .transform(digits)
    .pipe(z.string().regex(/^[\dA-Za-z/]{1,20}$/)),
  /** The 16 digits of the Sayad system, for cheques of Iran. */
  sayad: z
    .string()
    .max(80)
    .transform(digits)
    .pipe(z.string().regex(/^(\d{16})?$/))
    .transform((text) => text || null)
    .default(null),
  bank: line(80),
  holder: line(200),
  amount: z.bigint().positive(),
  dueOn: day,
  note: lines(500).default(''),
  contactId: z.uuid().nullable().default(null),
  invoiceId: z.uuid().nullable().default(null),
});
export async function addCheque(scope: TenantScope, raw: z.input<typeof newCheque>) {
  const { grant } = await begin(scope, 'payment.record');
  const data = newCheque.parse(raw);
  const { tx, businessId } = scope;
  const { currency } = await moneySetting(scope);
  price(data.amount, currency);
  let place: { branchId: string; ownerId: string; contactId: string | null };
  if (data.invoiceId) {
    if (data.direction !== 'received') throw new AppError('crm.invalid');
    const invoice = onlyAllowed(
      grant,
      await tx.invoice.findFirst({ where: { id: data.invoiceId } }),
    );
    if (invoice.status !== 'issued' || invoice.kind !== 'invoice')
      throw new AppError('invoice.not_issued');
    place = invoice;
  } else if (data.contactId) {
    const contact = await payer(scope, grant, data.contactId);
    place = { ...contact, contactId: contact.id };
  } else {
    const branch = await tx.branch.findFirst({
      where: {
        deletedAt: null,
        ...(grant.branches === 'all' ? {} : { id: { in: [...grant.branches] } }),
      },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
    if (!branch) throw new AppError('not_found');
    place = { branchId: branch.id, ownerId: scope.actor.id, contactId: null };
  }
  // The same paper is not written down twice.
  const twin = await tx.cheque.findFirst({
    where: {
      OR: [
        ...(data.sayad ? [{ sayad: data.sayad }] : []),
        {
          number: data.number,
          bank: data.bank,
          direction: data.direction,
          status: { not: 'returned' },
          // Two Sayad numbers that differ are two papers, of two accounts at the same bank.
          ...(data.sayad ? { sayad: null } : {}),
        },
      ],
    },
    select: { id: true },
  });
  if (twin) throw new AppError('cheque.twice');
  const row = await tx.cheque.create({
    data: {
      ...data,
      businessId,
      currency,
      dueOn: dateOf(data.dueOn),
      branchId: place.branchId,
      ownerId: place.ownerId,
      contactId: place.contactId,
    },
  });
  await note(scope, 'cheque', row.id, 'created');
  if (row.invoiceId)
    await note(scope, 'invoice', row.invoiceId, 'cheque', { amount: row.amount.toString() });
  await writeAudit(scope, {
    action: 'cheque.create',
    targetType: 'Cheque',
    targetId: row.id,
    after: { number: row.number, bank: row.bank, amount: audited(row.amount, currency) },
  });
  return row.id;
}

const moving = z.strictObject({
  ...revision.shape,
  to: z.enum(CHEQUE_STATUSES),
  /** The day when the money came. */
  on: day.optional(),
  reason: lines(300).default(''),
});
/** The next step of a cheque. When it is cleared, its money is written to the invoice, once. */
export async function moveCheque(scope: TenantScope, raw: z.input<typeof moving>) {
  const { id, version, to, on, reason } = moving.parse(raw);
  const { grant } = await begin(scope, 'payment.record');
  const { tx } = scope;
  await tx.$queryRaw`select 1 as one from "Cheque" where "id" = ${id}::uuid for update`;
  const row = onlyAllowed(grant, await tx.cheque.findFirst({ where: { id } }));
  if (row.version !== version) throw new AppError('crm.conflict');
  if (!CHEQUE_WAYS[statusOf(row.status)].includes(to)) throw new AppError('cheque.way');
  if (to === 'bounced' && !reason) throw new AppError('cheque.reason');
  const { today } = await todayOf(scope);
  const clearedOn = to === 'cleared' ? (on ?? today) : null;
  if (clearedOn && clearedOn > today) throw new AppError('invoice.future');
  await tx.cheque.update({
    where: { id },
    data: {
      status: to,
      clearedOn: clearedOn && dateOf(clearedOn),
      reason: reason || null,
      version: { increment: 1 },
    },
  });
  await note(scope, 'cheque', id, to, reason ? { reason } : {});
  if (to === 'cleared' && row.invoiceId)
    await takeForInvoice(scope, row.invoiceId, {
      provider: 'cheque',
      reference: id,
      amount: row.amount,
      method: 'cheque',
      receipt: row.number,
    });
  if (to === 'bounced' && row.invoiceId) {
    await note(scope, 'invoice', row.invoiceId, 'cheque_bounced', {
      amount: row.amount.toString(),
    });
    const invoice = await tx.invoice.findFirstOrThrow({ where: { id: row.invoiceId } });
    await tellOwner(scope, invoice, 'invoice_problem');
  }
  await writeAudit(scope, {
    action: 'cheque.move',
    targetType: 'Cheque',
    targetId: id,
    before: { status: row.status },
    after: { status: to, number: row.number, amount: audited(row.amount, row.currency) },
  });
}

const filter = z.strictObject({
  direction: z.enum(['received', 'issued']).nullable().default(null),
  status: z.enum(CHEQUE_STATUSES).nullable().default(null),
  q: z.string().max(200).default(''),
});
export async function cheques(scope: TenantScope, raw: z.input<typeof filter> = {}) {
  const { grant } = await look(scope, 'payment.view');
  const { direction, status, q } = filter.parse(raw);
  const { today } = await todayOf(scope);
  const text = toLatinDigits(q).trim();
  const contains = { contains: text, mode: 'insensitive' as const };
  const rows = await scope.tx.cheque.findMany({
    where: {
      AND: [
        limitTo(grant),
        text
          ? {
              OR: [
                { number: contains },
                { sayad: contains },
                { holder: contains },
                { bank: contains },
              ],
            }
          : {},
      ],
      ...(direction ? { direction } : {}),
      ...(status ? { status } : {}),
    },
    orderBy: [{ dueOn: 'asc' }, { id: 'asc' }],
    take: 200,
    include: { invoice: { select: { id: true, year: true, number: true } } },
  });
  return rows.map((row) => ({
    ...row,
    status: statusOf(row.status),
    currency: currencyOf(row.currency),
    dueOn: dayOf(row.dueOn),
    clearedOn: mayBeDay(row.clearedOn),
    isLate: ['pending', 'deposited'].includes(row.status) && dayOf(row.dueOn) < today,
    ways: CHEQUE_WAYS[statusOf(row.status)],
  }));
}

/** What comes due between two days: cheques and instalments together, for the calendar. */
export async function dues(scope: TenantScope, raw: { from: string; to: string }) {
  const { grant } = await look(scope, 'payment.view');
  const { from, to } = z.strictObject({ from: day, to: day }).parse(raw);
  const { tx } = scope;
  const { today } = await todayOf(scope);
  const papers = await tx.cheque.findMany({
    where: {
      ...limitTo(grant),
      dueOn: { gte: dateOf(from), lte: dateOf(to) },
      status: { not: 'returned' },
    },
    orderBy: { dueOn: 'asc' },
    take: 500,
  });
  const parts = await tx.$queryRaw<
    { id: string; invoiceId: string; dueOn: Date; amount: bigint; left: bigint; name: string }[]
  >`
    select p."id"::text, i."id"::text as "invoiceId", p."dueOn", p."amount", i."buyer"->>'name' as "name",
      greatest(0, least(p."amount", p."upto"
        - (i."paid" - i."refunded" + i."credited" - i."planBase")))::bigint as "left"
    from "Invoice" i join lateral (select x.*, (sum(x."amount") over (order by x."dueOn", x."id"))::bigint as "upto"
      from "Instalment" x where x."invoiceId" = i."id" and x."cancelledAt" is null) p on true
    where i."planBase" is not null and ${within(grant, 'i')}
      and p."dueOn" between ${from}::date and ${to}::date
    order by p."dueOn", p."id" limit 500`;
  const { currency } = await moneySetting(scope);
  return [
    ...papers.map((one) => ({
      kind: one.direction as 'received' | 'issued',
      id: one.id,
      invoiceId: one.invoiceId,
      day: dayOf(one.dueOn),
      amount: one.amount,
      name: one.holder,
      state:
        one.status === 'cleared'
          ? ('paid' as const)
          : one.status === 'bounced'
            ? ('bounced' as const)
            : dayOf(one.dueOn) < today
              ? ('overdue' as const)
              : ('open' as const),
    })),
    ...parts.map((one) => ({
      kind: 'instalment' as const,
      id: one.id,
      invoiceId: one.invoiceId,
      day: dayOf(one.dueOn),
      amount: one.amount,
      name: one.name,
      state:
        one.left === 0n
          ? ('paid' as const)
          : dayOf(one.dueOn) < today
            ? ('overdue' as const)
            : ('open' as const),
    })),
  ]
    .map((one) => ({ ...one, currency }))
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}
