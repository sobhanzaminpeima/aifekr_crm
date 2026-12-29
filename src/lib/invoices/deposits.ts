import { z } from 'zod';
import { writeAudit } from '@/lib/audit';
import { lockBusiness } from '@/lib/business/lock';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { audited, currencyOf, mayBeLine, price } from '@/lib/shop/common';
import { toLatinDigits } from '@/lib/text/digits';
import { searchText } from '@/lib/text/normalize';
import { begin, dateOf, day, dayOf, look, note, revision, todayOf, within } from './common';
import { BALANCE } from './invoices';
import { lockBoth, takeForInvoice } from './money';
import { moneySetting } from './setting';
import type { Grant } from '@/lib/access';
import { onlyAllowed } from '@/lib/access/records';

// Money that a person has seen in the bank account. The program finds the invoice, a person says yes.

const newDeposit = z.strictObject({
  nonce: z.uuid(),
  amount: z.bigint().positive(),
  paidOn: day,
  text: mayBeLine(300).default(''),
  trace: mayBeLine(60).default(''),
});
/** The same trace number, day and amount is the same money. */
export async function addDeposit(scope: TenantScope, raw: z.input<typeof newDeposit>) {
  const { grant } = await begin(scope, 'payment.record');
  mustSeeAll(grant);
  const { nonce, ...data } = newDeposit.parse(raw);
  const { tx, businessId, actor } = scope;
  const { currency } = await moneySetting(scope);
  price(data.amount, currency);
  const { today } = await todayOf(scope);
  if (data.paidOn > today) throw new AppError('invoice.future');
  const trace = toLatinDigits(data.trace);
  const key = trace ? `${data.paidOn}:${trace}:${data.amount}` : nonce;
  const there = await tx.deposit.findFirst({ where: { key } });
  if (there) {
    if (trace) throw new AppError('deposit.twice');
    return there.id;
  }
  const row = await tx.deposit.create({
    data: {
      ...data,
      trace,
      businessId,
      currency,
      key,
      paidOn: dateOf(data.paidOn),
      actorType: actor.type,
      actorId: actor.id,
    },
  });
  await writeAudit(scope, {
    action: 'deposit.create',
    targetType: 'Deposit',
    targetId: row.id,
    after: { amount: audited(row.amount, currency) },
  });
  return row.id;
}
/** The account of the bank belongs to the whole business, not to one branch. */
function mustSeeAll(grant: Grant) {
  if (grant.branches !== 'all' || grant.owner !== null) throw new AppError('access.denied');
}

export type Candidate = {
  id: string;
  version: number;
  year: number;
  number: number;
  name: string;
  open: bigint;
  /** Why it fits: the number or the name stands in the text, or the amount is the same. */
  why: 'number' | 'name' | 'amount';
};
type Paid = { amount: bigint; text: string; currency: string };
/** Open invoices that this money can belong to, the best first. Never one that is smaller. */
export async function candidates(
  { tx }: TenantScope,
  grant: Grant,
  { amount, text, currency }: Paid,
): Promise<Candidate[]> {
  const rows = await tx.$queryRaw<(Omit<Candidate, 'why'> & { part: boolean })[]>`
    select i."id"::text, i."version", i."year", i."number", i."buyer"->>'name' as "name",
      ${BALANCE}::bigint as "open",
      exists (select 1 from "Instalment" x where x."invoiceId" = i."id"
        and x."cancelledAt" is null and x."amount" = ${amount}) as "part"
    from "Invoice" i
    where i."kind" = 'invoice' and i."status" = 'issued' and i."currency" = ${currency}
      and ${BALANCE} >= ${amount} and ${within(grant, 'i')}
    order by (${BALANCE} = ${amount}) desc, i."dueOn", i."id" limit 500`;
  const said = searchText(text);
  const numbers = new Set(toLatinDigits(text).match(/\d+(?:-\d+)?/g) ?? []);
  const rank = { number: 0, name: 1, amount: 2 };
  return rows
    .flatMap(({ part, ...row }): Candidate[] => {
      const isSame = row.open === amount || part;
      const isNamed =
        numbers.has(`${row.year}-${row.number}`) || (isSame && numbers.has(String(row.number)));
      const name = searchText(row.name);
      if (isNamed) return [{ ...row, why: 'number' }];
      if (name.length > 3 && said.includes(name)) return [{ ...row, why: 'name' }];
      return isSame ? [{ ...row, why: 'amount' }] : [];
    })
    .sort(
      (a, b) => rank[a.why] - rank[b.why] || Number(b.open === amount) - Number(a.open === amount),
    )
    .slice(0, 5);
}

export async function deposits(
  scope: TenantScope,
  status: 'open' | 'matched' | 'ignored' = 'open',
) {
  const { grant } = await look(scope, 'payment.view');
  mustSeeAll(grant);
  const rows = await scope.tx.deposit.findMany({
    where: { status },
    orderBy: { id: 'desc' },
    take: 50,
    include: {
      payment: { select: { invoice: { select: { id: true, year: true, number: true } } } },
    },
  });
  const all = [];
  for (const row of rows)
    all.push({
      id: row.id,
      version: row.version,
      amount: row.amount,
      currency: currencyOf(row.currency),
      paidOn: dayOf(row.paidOn),
      text: row.text,
      trace: row.trace,
      invoice: row.payment?.invoice ?? null,
      found: status === 'open' ? await candidates(scope, grant, row) : [],
    });
  return all;
}

const matching = z.strictObject({ ...revision.shape, invoiceId: z.uuid() });
/** The money of one deposit goes to one invoice, once. */
export async function matchDeposit(scope: TenantScope, raw: z.input<typeof matching>) {
  const { id, version, invoiceId } = matching.parse(raw);
  const { grant } = await begin(scope, 'payment.record');
  mustSeeAll(grant);
  const { tx } = scope;
  const { invoice } = await lockBoth(scope, invoiceId);
  onlyAllowed(grant, invoice);
  const row = await openDeposit(scope, id, version);
  if (row.currency !== invoice.currency) throw new AppError('crm.conflict');
  const paymentId = await takeForInvoice(scope, invoiceId, {
    provider: 'hand',
    reference: `deposit-${id}`,
    amount: row.amount,
    method: 'transfer',
    receipt: row.trace,
    isInBank: true,
  });
  await tx.deposit.update({
    where: { id },
    data: { status: 'matched', paymentId, version: { increment: 1 } },
  });
  await note(scope, 'deposit', id, 'matched');
  await writeAudit(scope, {
    action: 'deposit.match',
    targetType: 'Deposit',
    targetId: id,
    after: {
      amount: audited(row.amount, row.currency),
      number: `${invoice.year}-${invoice.number}`,
    },
  });
  return paymentId;
}
/** Not from a customer. It can be taken back. */
export async function ignoreDeposit(
  scope: TenantScope,
  raw: z.input<typeof revision>,
  undo = false,
) {
  const { id, version } = revision.parse(raw);
  const { grant } = await begin(scope, 'payment.record');
  mustSeeAll(grant);
  const row = await openDeposit(scope, id, version, undo ? 'ignored' : 'open');
  const status = undo ? 'open' : 'ignored';
  await scope.tx.deposit.update({ where: { id }, data: { status, version: { increment: 1 } } });
  await writeAudit(scope, {
    action: 'deposit.ignore',
    targetType: 'Deposit',
    targetId: id,
    after: { status, amount: audited(row.amount, row.currency) },
  });
}
async function openDeposit({ tx }: TenantScope, id: string, version: number, status = 'open') {
  await tx.$queryRaw`select 1 as one from "Deposit" where "id" = ${id}::uuid for update`;
  const row = await tx.deposit.findFirst({ where: { id } });
  if (!row) throw new AppError('not_found');
  if (row.version !== version || row.status !== status) throw new AppError('crm.conflict');
  return row;
}

/**
 * A person has looked at the panel of the gateway: this visit brought no money. It frees the invoice
 * for another payment. Money that is found later is written down by hand.
 */
export async function closeUnclear(scope: TenantScope, visitId: string): Promise<void> {
  const { grant } = await begin(scope, 'payment.record');
  mustSeeAll(grant);
  const { tx } = scope;
  await lockBusiness(scope);
  const visit = await tx.paymentTry.findFirst({
    where: { id: z.uuid().parse(visitId), state: 'unclear' },
    include: { payment: true },
  });
  if (!visit) throw new AppError('not_found');
  await tx.paymentTry.update({
    where: { id: visit.id },
    data: { state: 'failed', version: { increment: 1 } },
  });
  await tx.payment.updateMany({
    where: { id: visit.paymentId, claimId: visit.id, status: 'started' },
    data: { claimId: null },
  });
  await writeAudit(scope, {
    action: 'payment.close',
    targetType: 'PaymentTry',
    targetId: visit.id,
    before: { state: 'unclear' },
    after: {
      state: 'failed',
      amount: audited(visit.payment.amount, currencyOf(visit.payment.currency)),
    },
  });
}

/** Visits to the bank that nobody could clear up. A person asks again or looks at the provider. */
export async function unclear(scope: TenantScope) {
  const { grant } = await look(scope, 'payment.view');
  mustSeeAll(grant);
  const rows = await scope.tx.paymentTry.findMany({
    where: { state: 'unclear' },
    orderBy: { id: 'desc' },
    take: 50,
    include: {
      payment: {
        select: {
          id: true,
          amount: true,
          currency: true,
          invoice: { select: { id: true, year: true, number: true } },
          order: { select: { id: true, number: true } },
        },
      },
    },
  });
  return rows.map(({ id, reference, createdAt, provider, payment }) => ({
    id,
    reference,
    createdAt,
    provider,
    paymentId: payment.id,
    amount: payment.amount,
    currency: currencyOf(payment.currency),
    invoice: payment.invoice,
    order: payment.order,
  }));
}
