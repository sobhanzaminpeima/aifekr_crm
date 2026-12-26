import { z } from 'zod';
import { writePlatformAudit } from '@/lib/audit';
import { placeOf } from '@/lib/billing/rules';
import { databaseNow, type Platform, type PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { isCurrency } from '@/lib/money/currency';
import { parsePhone } from '@/lib/phone';
import { statement } from '@/lib/resellers/account';
import { billsOf, stageOf } from '@/lib/resellers/debt';
import { cleanLine, cleanText } from '@/lib/text/normalize';
import { addDays, dayIn, partsOf, periodDays, startOfDay } from '@/lib/time';
import { mayPlatform } from './actions';
import { alertStaff, staffIdsOf } from './alerts';
import { authorizePlatform } from './authorize';
import { checkReason, isId, openForWork, writeBoth } from './business/open';
import type { PlatformProof } from './proof';

// Resellers, for the people of the platform: who they are, their terms, their account with us, and the
// businesses that go from one side to another.

const DAY = 86_400_000;
/** The start of SUPER-ADMIN.md. Every number can be changed for each reseller. */
export const USUAL_TERMS = {
  percent: 30,
  maxPercent: 40,
  steps: [
    { from: 10, percent: 33 },
    { from: 25, percent: 36 },
    { from: 50, percent: 40 },
  ],
  lowPercent: 20,
  minBusinesses: 5,
  dueDays: 10,
  blockDays: 10,
  graceDays: 30,
  trialDays: 14,
} as const;
export const LEVELS = ['start', 'silver', 'gold'] as const;

export async function openReseller({ tx }: PlatformScope, id: string) {
  const row = isId(id) ? await tx.reseller.findUnique({ where: { id } }) : null;
  if (!row) throw new AppError('not_found');
  return row;
}

export async function listResellers(scope: PlatformScope) {
  const me = await authorizePlatform(scope, 'reseller.view');
  const numbers = new Map((await scope.resellers()).map((row) => [row.id, row]));
  const rows = await scope.tx.reseller.findMany({ orderBy: { id: 'desc' }, take: 500 });
  const waiting = await scope.tx.resellerPayment.count({ where: { status: 'reported' } });
  const currencies = new Map(
    (await scope.tx.resellerTerms.findMany({ select: { resellerId: true, currency: true } })).map(
      (row) => [row.resellerId, row.currency],
    ),
  );
  return {
    canEdit: mayPlatform(me.role, 'reseller.edit'),
    waiting,
    rows: rows.map((row) => ({
      ...row,
      ...numbers.get(row.id)!,
      currency: currencies.get(row.id) ?? null,
    })),
  };
}

export async function readReseller(
  scope: PlatformScope,
  id: string,
  page: { before?: string } = {},
) {
  const me = await authorizePlatform(scope, 'reseller.view');
  const reseller = await openReseller(scope, id);
  const { tx } = scope;
  const now = await databaseNow(tx);
  const byReseller = { where: { resellerId: id } };
  const { lines, next } = await statement(tx, id, page);
  const businesses = await tx.business.findMany({
    ...byReseller,
    include: { subscription: { include: { plan: true } } },
    orderBy: { id: 'desc' },
    take: 200,
  });
  const ids = [
    ...new Set(lines.flatMap(({ forBusinessId }) => (forBusinessId ? [forBusinessId] : []))),
  ];
  const names = new Map(
    (
      await tx.business.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
    ).map((row) => [row.id, row.name]),
  );
  const moves = await tx.businessMove.findMany({
    where: { OR: [{ fromId: id }, { toId: id }] },
    include: { business: { select: { name: true } } },
    orderBy: { id: 'desc' },
    take: 50,
  });
  return {
    now,
    reseller,
    may: {
      edit: mayPlatform(me.role, 'reseller.edit'),
      correct: mayPlatform(me.role, 'reseller.correct'),
      confirm: mayPlatform(me.role, 'money.confirm'),
      move: mayPlatform(me.role, 'business.move'),
    },
    numbers: (await scope.resellers()).find((row) => row.id === id)!,
    members: await tx.resellerMember.findMany({ ...byReseller, orderBy: { id: 'asc' } }),
    terms: await tx.resellerTerms.findMany({ ...byReseller, orderBy: { id: 'desc' }, take: 20 }),
    brand: await tx.resellerBrand.findUnique(byReseller),
    bills: (await billsOf(tx, id, now)).toReversed(),
    payments: await tx.resellerPayment.findMany({
      ...byReseller,
      orderBy: { id: 'desc' },
      take: 50,
    }),
    lines: lines.map((line) => ({
      ...line,
      name: line.forBusinessId ? (names.get(line.forBusinessId) ?? null) : null,
    })),
    next,
    businesses,
    moves,
  };
}
export type ResellerPage = Awaited<ReturnType<typeof readReseller>>;

const line = (min: number, max: number) =>
  z.string().transform(cleanLine).pipe(z.string().min(min).max(max));
const newReseller = z.strictObject({
  id: z.uuid(),
  name: line(2, 100),
  region: z.enum(['iran', 'international']),
  person: line(2, 100),
  phone: z.string(),
  note: z.string().transform(cleanText).pipe(z.string().max(2000)),
});
export async function createReseller(
  scope: PlatformScope,
  input: z.input<typeof newReseller>,
  proof?: PlatformProof,
): Promise<string> {
  await authorizePlatform(scope, 'reseller.edit', proof);
  const read = newReseller.safeParse(input);
  if (!read.success) throw new AppError('reseller.input');
  const { id, name, region, person, note } = read.data;
  const phone = parsePhone(read.data.phone);
  if (!phone.ok) throw new AppError('reseller.phone');
  if (await scope.tx.reseller.findUnique({ where: { id }, select: { id: true } })) return id;
  await scope.tx.reseller.create({
    data: {
      id,
      name,
      region,
      status: 'active',
      contactName: person,
      contactPhone: phone.e164,
      note,
    },
  });
  if ((await scope.addPartner(id, phone.e164, person)) === 'elsewhere')
    throw new AppError('reseller.elsewhere');
  await writePlatformAudit(scope, {
    action: 'reseller.create',
    targetType: 'Reseller',
    targetId: id,
    after: { name, region },
  });
  return id;
}

/** applied: yes or no. active and stopped: back and forth. ended: for good. */
const STEPS: Record<string, readonly string[]> = {
  applied: ['active', 'refused'],
  active: ['stopped', 'ended'],
  stopped: ['active', 'ended'],
};
export type ResellerStatus = 'active' | 'refused' | 'stopped' | 'ended';
export async function setResellerStatus(
  scope: PlatformScope,
  { id, status, reason: typed }: { id: string; status: ResellerStatus; reason: string },
  proof?: PlatformProof,
): Promise<void> {
  await authorizePlatform(scope, 'reseller.edit', proof);
  const row = await openReseller(scope, id);
  const reason = checkReason(typed);
  if (!STEPS[row.status]?.includes(status)) throw new AppError('reseller.changed');
  const { count } = await scope.tx.reseller.updateMany({
    where: { id, version: row.version },
    data: { status, reason, version: { increment: 1 } },
  });
  if (count !== 1) throw new AppError('reseller.changed');
  await writePlatformAudit(scope, {
    action: 'reseller.status',
    targetType: 'Reseller',
    targetId: id,
    before: { status: row.status },
    after: { status, reason },
  });
}

const step = z.strictObject({ from: z.int().min(1).max(100_000), percent: z.int().min(0).max(60) });
const termsInput = z
  .strictObject({
    level: z.enum(LEVELS),
    percent: z.int().min(0).max(60),
    maxPercent: z.int().min(0).max(60),
    lowPercent: z.int().min(0).max(60),
    steps: z.array(step).max(5),
    minBusinesses: z.int().min(0).max(1000),
    minFrom: z.date(),
    creditLimit: z
      .bigint()
      .min(0n)
      .max(10n ** 14n),
    dueDays: z.int().min(1).max(60),
    blockDays: z.int().min(1).max(90),
    graceDays: z.int().min(7).max(180),
    trialDays: z.int().min(0).max(60),
    note: z.string().transform(cleanText).pipe(z.string().max(2000)),
  })
  .refine(({ percent, maxPercent, lowPercent }) => lowPercent <= percent && percent <= maxPercent)
  .refine(({ steps, percent, maxPercent }) =>
    steps.every(
      (one, i) =>
        one.percent >= (steps[i - 1]?.percent ?? percent) &&
        one.percent <= maxPercent &&
        one.from > (steps[i - 1]?.from ?? 0),
    ),
  );
export type TermsInput = z.input<typeof termsInput>;
/** A new version of the terms. It counts after the reseller has agreed in /partner. */
export async function offerTerms(
  scope: PlatformScope,
  id: string,
  input: TermsInput,
  proof?: PlatformProof,
): Promise<void> {
  const me = await authorizePlatform(scope, 'reseller.edit', proof);
  const row = await openReseller(scope, id);
  if (row.status === 'refused' || row.status === 'ended') throw new AppError('reseller.changed');
  const read = termsInput.safeParse(input);
  if (!read.success) throw new AppError('reseller.terms');
  const { level, ...terms } = read.data;
  const currency = row.region === 'iran' ? 'IRR' : 'USD';
  const made = await scope.tx.resellerTerms.create({
    data: { ...terms, resellerId: id, currency, staffId: me.staffId },
  });
  if (level !== row.level) await scope.tx.reseller.update({ where: { id }, data: { level } });
  await writePlatformAudit(scope, {
    action: 'reseller.terms',
    targetType: 'Reseller',
    targetId: id,
    after: { ...terms, level, termsId: made.id, creditLimit: terms.creditLimit.toString() },
  });
}

export async function decideResellerPayment(
  scope: PlatformScope,
  { id, yes, reason: typed }: { id: string; yes: boolean; reason: string },
  proof?: PlatformProof,
): Promise<void> {
  await authorizePlatform(scope, 'money.confirm', proof);
  const row = isId(id) ? await scope.tx.resellerPayment.findUnique({ where: { id } }) : null;
  if (!row) throw new AppError('not_found');
  const reason = yes ? null : checkReason(typed);
  if (!(await scope.decideResellerPayment(id, yes, reason))) throw new AppError('money.over');
  await writePlatformAudit(scope, {
    action: yes ? 'reseller.payment' : 'reseller.payment_refuse',
    targetType: 'Reseller',
    targetId: row.resellerId,
    after: { payment: id, amount: row.amount.toString(), currency: row.currency, reason },
  });
  if (yes) await judge(scope, row.resellerId);
}

export async function correctAccount(
  scope: PlatformScope,
  input: { id: string; amount: bigint; reason: string; key: string },
  proof?: PlatformProof,
): Promise<void> {
  await authorizePlatform(scope, 'reseller.correct', proof);
  await openReseller(scope, input.id);
  const reason = checkReason(input.reason);
  if (input.amount === 0n || !isId(input.key)) throw new AppError('reseller.amount');
  const terms = await scope.tx.resellerTerms.count({
    where: { resellerId: input.id, agreedAt: { not: null } },
  });
  if (terms === 0) throw new AppError('reseller.no_terms');
  await scope.correctReseller({ ...input, resellerId: input.id, reason });
  await writePlatformAudit(scope, {
    action: 'reseller.correct',
    targetType: 'Reseller',
    targetId: input.id,
    after: { amount: input.amount.toString(), reason },
  });
  await judge(scope, input.id);
}

/** Asks the owners of a business. Nothing moves before one of them says yes. */
export async function askMove(
  scope: PlatformScope,
  { businessId, toId, reason: typed }: { businessId: string; toId: string | null; reason: string },
  proof?: PlatformProof,
): Promise<void> {
  const me = await authorizePlatform(scope, 'business.move', proof);
  const reason = checkReason(typed);
  const business = await openForWork(scope, businessId);
  const { resellerId: fromId } = await business.own.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { resellerId: true },
  });
  if (business.status === 'closed') throw new AppError('business.is_closed');
  if (fromId === toId) throw new AppError('move.same');
  if (toId) {
    const to = await openReseller(scope, toId);
    if (
      to.status !== 'active' ||
      to.region !== business.region ||
      !['good', 'late'].includes(to.stage)
    )
      throw new AppError('move.closed');
  }
  const now = await databaseNow(scope.tx);
  // One that nobody has answered in time makes room.
  await business.own.businessMove.updateMany({
    where: { businessId, state: 'asked', expiresAt: { lte: now } },
    data: { state: 'withdrawn', decidedAt: now },
  });
  if ((await business.own.businessMove.count({ where: { businessId, state: 'asked' } })) > 0)
    throw new AppError('move.waits');
  await business.own.businessMove.create({
    data: {
      businessId,
      fromId,
      toId,
      reason,
      askedByType: 'support',
      askedById: me.staffId,
      expiresAt: new Date(now.getTime() + 14 * DAY),
    },
  });
  await scope.alertOwners(businessId, 'move_asked', {});
  await writeBoth(scope, business, {
    action: 'business.move_ask',
    after: { fromId, toId, reason },
  });
}
export async function withdrawMove(
  scope: PlatformScope,
  businessId: string,
  proof?: PlatformProof,
): Promise<void> {
  const me = await authorizePlatform(scope, 'business.move', proof);
  const business = await openForWork(scope, businessId);
  const { count } = await business.own.businessMove.updateMany({
    where: { businessId, state: 'asked' },
    data: { state: 'withdrawn', decidedById: me.staffId, decidedAt: new Date() },
  });
  if (count === 0) throw new AppError('move.over');
  await writeBoth(scope, business, { action: 'business.move_withdraw' });
}

/** Writes what not paying means for this reseller now. */
async function judge(scope: PlatformScope, id: string): Promise<void> {
  const { tx } = scope;
  const now = await databaseNow(tx);
  const row = await tx.reseller.findUniqueOrThrow({ where: { id } });
  const terms = await tx.resellerTerms.findFirst({
    where: { resellerId: id, agreedAt: { not: null } },
    orderBy: { agreedAt: 'desc' },
  });
  if (!terms) return;
  const stage = stageOf(await billsOf(tx, id, now), terms, now);
  if (stage === row.stage) return;
  await tx.reseller.update({ where: { id }, data: { stage, stageAt: now } });
  await writePlatformAudit(scope, {
    action: 'reseller.stage',
    targetType: 'Reseller',
    targetId: id,
    before: { stage: row.stage },
    after: { stage },
  });
  if (stage !== 'good')
    await alertStaff(
      scope,
      await staffIdsOf(scope, { roles: ['owner', 'finance'] }),
      'reseller_unpaid',
      { reseller: row.name },
    );
}

/**
 * The invoices of the months that are over, and the step that a late payment leads to. For the worker;
 * it can run as often as it likes.
 */
export async function resellersDay(
  platform: Pick<Platform, 'withPlatform'>,
  { signal, onError }: { signal: AbortSignal; onError: (id: string, error: unknown) => void },
): Promise<number> {
  const actor = { type: 'system', id: 'worker' } as const;
  const ids = await platform.withPlatform(actor, async ({ tx }) =>
    (
      await tx.reseller.findMany({
        where: { status: { in: ['active', 'stopped', 'ended'] } },
        select: { id: true },
        orderBy: { id: 'asc' },
      })
    ).map(({ id }) => id),
  );
  let done = 0;
  for (const id of ids) {
    if (signal.aborted) break;
    try {
      await platform.withPlatform(actor, async (scope) => {
        const { region, createdAt } = await scope.tx.reseller.findUniqueOrThrow({ where: { id } });
        const now = await databaseNow(scope.tx);
        const { zone, calendar } = placeOf(region);
        const until = startOfDay(periodDays(dayIn(now, zone), 'month', calendar).from, zone);
        const last = await scope.tx.resellerInvoice.findFirst({
          where: { resellerId: id },
          orderBy: { untilAt: 'desc' },
        });
        const from = last?.untilAt ?? createdAt;
        if (from < until) {
          const { year, month } = partsOf(addDays(dayIn(until, zone), -1), calendar);
          await scope.closeResellerMonth({
            resellerId: id,
            month: `${year}-${String(month).padStart(2, '0')}`,
            from,
            until,
          });
        }
        await judge(scope, id);
      });
      done += 1;
    } catch (error) {
      onError(id, error);
    }
  }
  return done;
}
export const termsCurrency = (region: string) => {
  const code = region === 'iran' ? 'IRR' : 'USD';
  return isCurrency(code) ? code : 'IRR';
};

/** Who serves this business, what waits for its owner, and where it could go. */
export async function moveState(scope: PlatformScope, businessId: string) {
  const me = await authorizePlatform(scope, 'business.view');
  const { tx } = scope;
  const { resellerId, region } = await tx.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { resellerId: true, region: true },
  });
  const asked = await tx.businessMove.findFirst({
    where: { businessId, state: 'asked', expiresAt: { gt: await databaseNow(tx) } },
  });
  const rows = await tx.reseller.findMany({ select: { id: true, name: true } });
  const nameOf = (id: string | null) => rows.find((row) => row.id === id)?.name ?? null;
  const open = await tx.reseller.findMany({
    where: { status: 'active', region, stage: { in: ['good', 'late'] } },
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
  return {
    resellerId,
    name: nameOf(resellerId),
    asked: asked && { toId: asked.toId, to: nameOf(asked.toId) },
    to: open.filter(({ id }) => id !== resellerId),
    canMove: mayPlatform(me.role, 'business.move'),
  };
}
export type MoveState = Awaited<ReturnType<typeof moveState>>;
