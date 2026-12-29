import { z } from 'zod';
import { onlyAllowed } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import { databaseNow, type TenantScope } from '@/lib/db';
import { isForDevelopers } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { enqueue } from '@/lib/outbox';
import type { Run } from '@/lib/payment';
import { begin, dayOf, note, partyOf, type Party } from './common';
import { lockInvoice } from './invoices';
import { numberOf } from './settle';

// The tax system of Iran. Here is only our side: what an invoice needs, the queue, and a double. The
// official form is not written down anywhere in this file, and nothing here was guessed about it. The
// real adapter comes only from the official documents and after a tax adviser has agreed.

export const TAX_TOPIC = 'tax.submit';
export const PROBLEMS = [
  'seller_id',
  'seller_economic',
  'seller_postal',
  'buyer_id',
  'buyer_postal',
  'currency',
  'lines',
] as const;
export type TaxProblem = (typeof PROBLEMS)[number];

/** An invoice in our own words. An adapter turns it into what the system wants. */
export type TaxDocument = {
  id: string;
  kind: 'invoice' | 'credit';
  number: string;
  /** The number of the invoice that a credit note is about. */
  of: string | null;
  issuedOn: string;
  currency: string;
  seller: Party;
  buyer: Party;
  lines: {
    title: string;
    quantity: number;
    unitPrice: bigint;
    discount: bigint;
    taxRate: number;
    tax: bigint;
    total: bigint;
  }[];
  taxTotal: bigint;
  total: bigint;
};
export type TaxAnswer =
  | { status: 'accepted' | 'sent'; reference: string }
  | { status: 'rejected'; reason: string }
  /** Not reachable. The queue tries again. */
  | { status: 'later' };
export type TaxSystem = {
  name: string;
  submit: (document: TaxDocument) => Promise<TaxAnswer>;
  ask: (reference: string) => Promise<TaxAnswer>;
};

/** What is missing before the invoice can go anywhere. Our own list, for a tax adviser to check. */
export function problemsOf({ seller, buyer, currency, lines }: TaxDocument): TaxProblem[] {
  const isId = (text: string) => /^\d{10,14}$/.test(text);
  const isPostal = (text: string) => /^\d{10}$/.test(text);
  const checks: Record<TaxProblem, boolean> = {
    seller_id: !isId(seller.nationalId),
    seller_economic: !/^\d{11,14}$/.test(seller.economicCode),
    seller_postal: !isPostal(seller.postalCode),
    buyer_id: buyer.nationalId !== '' && !isId(buyer.nationalId),
    buyer_postal: buyer.postalCode !== '' && !isPostal(buyer.postalCode),
    currency: currency !== 'IRR',
    lines: lines.length === 0,
  };
  return PROBLEMS.filter((name) => checks[name]);
}

/** Answers at once, from the document alone. Nothing leaves this computer. */
export const fakeTaxSystem: TaxSystem = {
  name: 'fake',
  submit: async ({ id }) => ({ status: 'sent', reference: 'FAKE-' + id.slice(-8) }),
  ask: async (reference) => ({ status: 'accepted', reference }),
};
/** Null on every real server: the switch works only where the pages for developers do. */
export const taxSystem = (
  env: Record<string, string | undefined> = process.env,
): TaxSystem | null =>
  env.CRM_TAX_SYSTEM === 'fake' && isForDevelopers(env) && env.CRM_PILOT !== 'on'
    ? fakeTaxSystem
    : null;

async function documentOf({ tx }: TenantScope, id: string): Promise<TaxDocument> {
  const row = await tx.invoice.findFirst({
    where: { id, status: 'issued' },
    include: { lines: { orderBy: { position: 'asc' } }, source: true },
  });
  if (!row) throw new AppError('invoice.not_issued');
  return {
    id,
    kind: row.kind as 'invoice' | 'credit',
    number: numberOf(row),
    of: row.source && numberOf(row.source),
    issuedOn: dayOf(row.issuedOn!),
    currency: row.currency,
    seller: partyOf(row.seller),
    buyer: partyOf(row.buyer),
    lines: row.lines,
    taxTotal: row.taxTotal,
    total: row.total,
  };
}

/** Puts an issued invoice into the queue, once. A refused one may go again. */
export async function queueTax(
  scope: TenantScope,
  invoiceId: string,
  system: TaxSystem | null = taxSystem(),
): Promise<TaxProblem[]> {
  const { grant } = await begin(scope, 'invoice.edit');
  if (!system) throw new AppError('tax.off');
  const { tx, businessId } = scope;
  const invoice = onlyAllowed(grant, await lockInvoice(scope, z.uuid().parse(invoiceId)));
  const problems = problemsOf(await documentOf(scope, invoice.id));
  if (problems.length > 0) return problems;
  const there = await tx.taxSubmission.findFirst({ where: { invoiceId } });
  if (there && !['rejected', 'failed'].includes(there.status)) throw new AppError('tax.queued');
  const row = there
    ? await tx.taxSubmission.update({
        where: { id: there.id },
        data: { status: 'queued', problems: [], attempts: 0, version: { increment: 1 } },
      })
    : await tx.taxSubmission.create({ data: { businessId, invoiceId, provider: system.name } });
  await enqueue(scope, {
    topic: TAX_TOPIC,
    payload: { id: row.id },
    idempotencyKey: `${row.id}:${row.version}`,
  });
  await note(scope, 'invoice', invoiceId, 'tax');
  await writeAudit(scope, {
    action: 'invoice.tax',
    targetType: 'Invoice',
    targetId: invoiceId,
    after: { number: numberOf(invoice), status: 'queued' },
  });
  return [];
}

/** The work of the queue. No transaction is open while the system is asked. Throws to try again. */
export async function sendTax(run: Run, id: string, system: TaxSystem | null = taxSystem()) {
  const found = await run(async (scope) => {
    const row = await scope.tx.taxSubmission.findFirst({ where: { id } });
    return row && { row, document: await documentOf(scope, row.invoiceId) };
  });
  if (!found || !['queued', 'sent'].includes(found.row.status)) return;
  if (!system || system.name !== found.row.provider) return;
  const { row, document } = found;
  let answer: TaxAnswer = row.reference
    ? await system.ask(row.reference)
    : await system.submit(document);
  if (answer.status === 'sent') {
    await save(run, id, answer);
    answer = await system.ask(answer.reference);
  }
  await save(run, id, answer);
  if (answer.status === 'later') throw new AppError('tax.later');
}
const save = (run: Run, id: string, answer: TaxAnswer) =>
  run(async ({ tx }) => {
    await tx.taxSubmission.updateMany({
      where: { id, status: { in: ['queued', 'sent'] } },
      data: {
        attempts: { increment: 1 },
        version: { increment: 1 },
        ...(answer.status === 'later'
          ? {}
          : answer.status === 'rejected'
            ? { status: 'rejected', problems: [answer.reason] }
            : {
                status: answer.status,
                reference: answer.reference,
                sentAt: await databaseNow(tx),
              }),
      },
    });
  });
