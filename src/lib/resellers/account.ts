import { z } from 'zod';
import type { PartnerScope, Prisma } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { cleanLine } from '@/lib/text/normalize';
import { billsOf } from './debt';
import { authorizePartner } from './roles';
import { partnerNow, termsOf } from './sales';

const LINES = 100;
type Reads = Pick<Prisma.TransactionClient, 'resellerEntry'>;
/** The newest lines first, each with the balance after it. Page by page with the id of the last. */
export async function statement(
  tx: Reads,
  resellerId: string,
  { before, take = LINES }: { before?: string; take?: number } = {},
) {
  const older = before && z.uuid().safeParse(before).success ? { id: { lt: before } } : {};
  const where = { resellerId, ...older };
  const rows = await tx.resellerEntry.findMany({ where, orderBy: { id: 'desc' }, take: take + 1 });
  const { _sum } = await tx.resellerEntry.aggregate({ where, _sum: { amount: true } });
  let balance = _sum.amount ?? 0n;
  const lines = rows.slice(0, take).map((row) => {
    const line = { ...row, balance };
    balance -= row.amount;
    return line;
  });
  return { lines, next: rows.length > take ? lines.at(-1)!.id : null };
}

export async function readAccount(s: PartnerScope, page: { before?: string } = {}) {
  authorizePartner(s, 'money.view');
  const { tx, house } = s;
  const now = await partnerNow(s);
  const { agreed } = await termsOf(s);
  const account = await s.account();
  const names = new Map((await s.businesses({ limit: 200 })).map(({ id, name }) => [id, name]));
  const { lines, next } = await statement(tx, house.id, page);
  return {
    now,
    account,
    terms: agreed,
    /** How much more can be sold before the credit limit is reached. */
    room: agreed ? account.balance + agreed.creditLimit : null,
    bills: (await billsOf(tx, house.id, now)).toReversed(),
    // A business that has moved away has no name here any more.
    lines: lines.map((line) => ({
      ...line,
      name: line.forBusinessId ? (names.get(line.forBusinessId) ?? null) : null,
    })),
    next,
    payments: await tx.resellerPayment.findMany({ orderBy: { id: 'desc' }, take: 50 }),
  };
}

/** The reseller says that money is on its way. It counts after a person of ours has seen it. */
export async function reportPayment(
  s: PartnerScope,
  input: { amount: bigint; reference: string },
): Promise<void> {
  authorizePartner(s, 'money.report');
  const reference = cleanLine(input.reference);
  if (reference.length < 4 || reference.length > 100) throw new AppError('partner.reference');
  if (input.amount <= 0n || input.amount > 10n ** 15n) throw new AppError('partner.amount');
  const { agreed } = await termsOf(s);
  if (!agreed) throw new AppError('partner.sold.terms');
  // Only the columns that a reseller may write. The state of a payment is not among them.
  const saved = await s.tx.$queryRaw<{ reference: string }[]>`
    insert into "ResellerPayment" ("resellerId", "amount", "currency", "reference", "reportedById")
    values (${s.house.id}::uuid, ${input.amount}, ${agreed.currency}, ${reference}, ${s.me.userId}::uuid)
    on conflict ("resellerId", "reference") do nothing returning "reference"`;
  if (saved.length !== 1) throw new AppError('partner.reference_used');
  await s.log('partner.payment', { amount: input.amount.toString(), currency: agreed.currency });
}

/** One monthly invoice with the lines that it adds up. Payments are not among them. */
export async function readInvoice(s: PartnerScope, id: string) {
  authorizePartner(s, 'money.view');
  const bill = z.uuid().safeParse(id).success
    ? await s.tx.resellerInvoice.findUnique({ where: { id } })
    : null;
  if (!bill) throw new AppError('not_found');
  const lines = await s.tx.resellerEntry.findMany({
    where: {
      kind: { in: ['charge', 'item', 'unused', 'refund'] },
      createdAt: { gte: bill.fromAt, lt: bill.untilAt },
    },
    orderBy: { id: 'asc' },
  });
  const names = new Map((await s.businesses({ limit: 200 })).map((one) => [one.id, one.name]));
  return {
    bill,
    lines: lines.map((line) => ({
      ...line,
      name: line.forBusinessId ? (names.get(line.forBusinessId) ?? null) : null,
    })),
  };
}
