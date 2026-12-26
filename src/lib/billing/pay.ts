import { z } from 'zod';
import { raiseAlert } from '@/lib/alerts';
import { writeAudit } from '@/lib/audit';
import { lockBusiness } from '@/lib/business/lock';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { enqueue } from '@/lib/outbox';
import type { Run } from '@/lib/payment';
import { ownersOf } from '@/lib/pilot/owners';
import { startReading, startWork } from '@/lib/staff/work';
import { cleanLine, cleanText } from '@/lib/text/normalize';
import { toLatinDigits } from '@/lib/text/digits';
import type { OwnBank } from './bank';
import { cost } from './plan';
import { placeOfBusiness } from './rules';

// Money that a business pays us. It counts only after our server has asked the bank, or after a
// person of the platform has seen a transfer. One row is one visit to the bank.

export async function invoiceById(s: TenantScope, id: string) {
  await startReading(s, 'subscription.view');
  const row = z.uuid().safeParse(id).success
    ? await s.tx.platformInvoice.findFirst({
        where: { id },
        include: { payments: { orderBy: { id: 'desc' } }, source: { select: { number: true } } },
      })
    : null;
  if (!row) throw new AppError('not_found');
  return row;
}

async function payable(s: TenantScope, id: string) {
  await startWork(s, 'subscription.change');
  const invoice = await invoiceById(s, id);
  if (invoice.status !== 'open') throw new AppError('billing.not_open');
  if (invoice.dueAt <= (await databaseNow(s.tx))) throw new AppError('billing.too_old');
  if (invoice.payments.some((one) => one.status === 'reported' || isAsked(one)))
    throw new AppError('billing.payment_waits');
  return invoice;
}
const isAsked = (one: { status: string; askedAt: Date | null }) =>
  one.status === 'started' && one.askedAt !== null;

/** So often somebody can go to the bank for one invoice. */
const MOST_VISITS = 20;

/** Leads the owner to the bank. `pageOf` is our own page of this visit. */
export async function goToBank(
  run: Run,
  bank: OwnBank,
  { invoiceId, id, title }: { invoiceId: string; id: string; title: string },
  pageOf: (id: string) => string,
): Promise<string> {
  // Whoever has paid in another window must not pay again.
  for (const one of await run((s) => visitsOf(s, invoiceId))) await checkVisit(run, bank, one);
  const invoice = await run((s) => payable(s, invoiceId));
  if (invoice.payments.length >= MOST_VISITS) throw new AppError('billing.too_old');
  const amount = cost(invoice.total, invoice.currency);
  const { reference, url } = await bank.start({ id, amount, title, page: pageOf(id) });
  await run(async (s) => {
    await payable(s, invoiceId);
    await s.tx.platformPayment.create({
      data: {
        id,
        businessId: s.businessId,
        invoiceId,
        method: 'online',
        status: 'started',
        amount: invoice.total,
        currency: invoice.currency,
        provider: bank.name,
        reference,
        actorType: s.actor.type,
        actorId: s.actor.id,
      },
    });
    await askLater(s, id, 0);
  });
  return url;
}
const visitsOf = async ({ tx }: TenantScope, invoiceId: string) =>
  (
    await tx.platformPayment.findMany({
      where: { invoiceId, method: 'online', status: 'started' },
      select: { id: true },
      orderBy: { id: 'asc' },
    })
  ).map(({ id }) => id);

export const OWN_CHECK_TOPIC = 'billing.check';
/** Minutes after which we ask the bank again, when nobody came back. */
const WAITS = [5, 15, 30, 60, 180, 720, 1440];
async function askLater(s: TenantScope, id: string, round: number) {
  const due = (await databaseNow(s.tx)).getTime() + WAITS[round]! * 60_000;
  await enqueue(
    s,
    { topic: OWN_CHECK_TOPIC, payload: { id, round }, idempotencyKey: `${id}:${round}` },
    new Date(due),
  );
}
export async function recheck(run: Run, bank: OwnBank | null, id: string, round: number) {
  const state = bank ? await checkVisit(run, bank, id) : 'waiting';
  if (state !== 'waiting') return;
  if (round + 1 < WAITS.length) return run((s) => askLater(s, id, round + 1));
  // The bank gives money that we did not take back by itself. What we asked for stays open, so a
  // person sees it in /admin.
  await run(({ tx }) =>
    tx.platformPayment.updateMany({
      where: { id, status: 'started', askedAt: null },
      data: { status: 'failed', version: { increment: 1 } },
    }),
  );
}

/** Asks the bank about one visit and, when it is paid, lets the database settle it. */
export async function checkVisit(
  run: Run,
  bank: OwnBank,
  id: string,
): Promise<'paid' | 'excess' | 'failed' | 'waiting'> {
  const read = () =>
    run(({ tx }) => tx.platformPayment.findFirst({ where: { id, method: 'online' } }));
  let visit = await read();
  if (!visit || (visit.status === 'started' && visit.provider !== bank.name)) return 'waiting';
  if (visit.status !== 'started') return visit.status === 'verified' ? 'paid' : 'failed';
  const amount = cost(visit.amount, visit.currency);
  const reference = visit.reference!;
  if (!visit.askedAt) {
    const seen = await bank.look({ id, reference, amount });
    if (seen === 'failed') return end(run, id);
    if (seen !== 'ready') return 'waiting';
    if (!(await run((s) => claim(s, id)))) return 'waiting';
    visit = await read();
    if (visit?.status !== 'started' || !visit.askedAt) return checkVisit(run, bank, id);
  }
  const answer = await bank.verify({ id, reference, amount });
  if (answer.status === 'failed' && !answer.reason) return end(run, id);
  // Another amount, or no answer: it stays open and asked for, so a person sees it in /admin.
  if (answer.status !== 'paid' || answer.amount.amount !== visit.amount) return 'waiting';
  return run(async (s) => {
    await lockBusiness(s);
    return settle(s, id, answer.receipt);
  });
}
/** Only one visit takes the money of an invoice. The bank gives that of the others back by itself. */
async function claim(s: TenantScope, id: string): Promise<boolean> {
  await lockBusiness(s);
  const row = await s.tx.platformPayment.findFirst({
    where: { id, status: 'started' },
    include: { invoice: { select: { status: true, payments: true } } },
  });
  if (!row || row.invoice.status !== 'open') return false;
  if (row.invoice.payments.some((one) => one.id !== id && isAsked(one))) return false;
  if (!row.askedAt)
    await s.tx.platformPayment.updateMany({
      where: { id },
      data: { askedAt: await databaseNow(s.tx) },
    });
  return true;
}
const end = (run: Run, id: string) =>
  run(async ({ tx }) => {
    await tx.platformPayment.updateMany({
      where: { id, status: 'started' },
      data: { status: 'failed', version: { increment: 1 } },
    });
    return 'failed' as const;
  });

async function settle(s: TenantScope, id: string, receipt: string) {
  const [row] = await s.tx.$queryRaw<[{ what: 'paid' | 'excess' | 'already' }]>`
    select billing_settle(${id}::uuid, ${receipt}) as what`;
  if (row.what === 'already') return 'paid' as const;
  await tellPaid(s, id, row.what);
  return row.what;
}
/** Also after a transfer, where a person of the platform has settled it. */
export async function tellPaid(s: TenantScope, id: string, what: 'paid' | 'excess') {
  const { name } = await placeOfBusiness(s);
  for (const owner of await ownersOf(s))
    await raiseAlert(s, owner, what === 'paid' ? 'plan_paid' : 'plan_paid_twice', {
      business: name,
    });
  await writeAudit(s, {
    action: 'billing.paid',
    targetType: 'PlatformPayment',
    targetId: id,
    after: { what },
  });
}

/** A wrong number, or no transfer at all: the owner takes the report back and can pay again. */
export async function withdrawTransfer(s: TenantScope, id: string): Promise<void> {
  await startWork(s, 'subscription.change');
  await lockBusiness(s);
  const { count } = await s.tx.platformPayment.updateMany({
    where: { id: z.uuid().parse(id), method: 'transfer', status: 'reported' },
    data: { status: 'failed', version: { increment: 1 } },
  });
  if (!count) throw new AppError('crm.conflict');
  await writeAudit(s, {
    action: 'billing.transfer_back',
    targetType: 'PlatformPayment',
    targetId: id,
  });
}

const transferInput = z.strictObject({ invoiceId: z.uuid(), code: z.string(), note: z.string() });
/** The other way to pay: the owner tells us of a transfer, and a person of ours looks for it. */
export async function reportTransfer(s: TenantScope, raw: z.input<typeof transferInput>) {
  const input = transferInput.parse(raw);
  const code = cleanLine(toLatinDigits(input.code));
  if (!/^[\dA-Za-z/-]{4,40}$/.test(code)) throw new AppError('billing.transfer_code');
  const invoice = await payable(s, input.invoiceId);
  const { id } = await s.tx.platformPayment.create({
    data: {
      businessId: s.businessId,
      invoiceId: invoice.id,
      method: 'transfer',
      status: 'reported',
      amount: invoice.total,
      currency: invoice.currency,
      receipt: code,
      note: cleanText(input.note).slice(0, 500),
      actorType: s.actor.type,
      actorId: s.actor.id,
    },
    select: { id: true },
  });
  await writeAudit(s, {
    action: 'billing.transfer',
    targetType: 'PlatformPayment',
    targetId: id,
    after: { invoiceId: invoice.id },
  });
}
