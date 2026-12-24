import { z } from 'zod';
import { accessOf, allows, authorize } from '@/lib/access';
import { checkProof, type Proof } from '@/lib/accounts/proof';
import { writeAudit } from '@/lib/audit';
import { lockBusiness } from '@/lib/business/lock';
import type { SupportScope, TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { cleanLine } from '@/lib/text/normalize';
import type { Marks } from './marks';
import { readVisits } from './visits';

/** The database allows 1 to 72. */
export const HOURS = [1, 2, 4, 8, 24, 48, 72] as const;
export const LONGEST = 72;
const PAST_SHOWN = 20;

const reasonSchema = z.string().transform(cleanLine).pipe(z.string().min(3).max(500));
const hoursSchema = z.number().int().min(1).max(LONGEST);
const scopeSchema = z.enum(['read', 'write']);

/** What somebody asks for or opens. Used on both sides. */
export function checkWish(input: { scope: string; hours: number; reason: string }) {
  const reason = reasonSchema.safeParse(input.reason);
  if (!reason.success) throw new AppError('support.reason');
  const hours = hoursSchema.safeParse(input.hours);
  if (!hours.success) throw new AppError('support.hours');
  const scope = scopeSchema.safeParse(input.scope);
  if (!scope.success) throw new AppError('support.scope');
  return { reason: reason.data, hours: hours.data, scope: scope.data };
}

const isId = (id: string) => z.uuid().safeParse(id).success;

const ROW = {
  id: true,
  status: true,
  scope: true,
  hours: true,
  reason: true,
  staffName: true,
  createdAt: true,
  decidedAt: true,
  endsAt: true,
  endedAt: true,
  endedByType: true,
} as const;

/** The page of the owner. Who may read the log of the business may also see who of us was here. */
export async function supportPage(scope: TenantScope, marks: Marks = {}) {
  await authorize(scope, 'audit.view');
  const { tx } = scope;
  const now = new Date();
  const open = { status: 'open', endsAt: { gt: now } } as const;
  const newest = { createdAt: 'desc' } as const;
  return {
    canDecide: allows(await accessOf(scope), 'support_access.grant'),
    waiting: await tx.supportAccess.findMany({
      where: { status: 'requested' },
      select: ROW,
      orderBy: { createdAt: 'asc' },
      take: 50,
    }),
    open: await tx.supportAccess.findMany({
      where: open,
      select: ROW,
      orderBy: { endsAt: 'asc' },
      take: 50,
    }),
    past: await tx.supportAccess.findMany({
      where: { NOT: [{ status: 'requested' }, open] },
      select: ROW,
      orderBy: newest,
      take: PAST_SHOWN,
    }),
    visits: await readVisits(scope, marks),
  };
}
export type SupportPage = Awaited<ReturnType<typeof supportPage>>;

/**
 * What is open at this moment, for the line above every page. Everybody who works in this business
 * may know that somebody else can look into it.
 */
export async function openNow(scope: TenantScope) {
  const access = await accessOf(scope);
  if (!access) return { canEnd: false, rows: [] };
  return {
    canEnd: allows(access, 'support_access.grant'),
    rows: await scope.tx.supportAccess.findMany({
      where: { status: 'open', endsAt: { gt: new Date() } },
      select: { id: true, staffName: true, scope: true, endsAt: true },
      orderBy: { endsAt: 'asc' },
      take: 50,
    }),
  };
}

/** Only an owner, one change after the other. The right counts as it is after the wait. */
async function startDeciding(scope: TenantScope): Promise<void> {
  await authorize(scope, 'support_access.grant');
  await lockBusiness(scope);
  await authorize(scope, 'support_access.grant');
}
function needProof(scope: TenantScope, proof: Proof | undefined): void {
  if (!proof) throw new AppError('proof.needed');
  checkProof(scope, proof);
}

/** A request that still waits. One of another business does not exist here. */
async function waitingOne({ tx }: TenantScope, id: string) {
  const row = isId(id) ? await tx.supportAccess.findFirst({ where: { id }, select: ROW }) : null;
  if (!row) throw new AppError('not_found');
  if (row.status !== 'requested') throw new AppError('support.over');
  return row;
}

/** Says yes to a request: for the same time or less, and never for more than was asked. */
export async function acceptSupport(
  scope: TenantScope,
  input: { id: string; hours: number; scope: string; proof?: Proof },
): Promise<void> {
  await startDeciding(scope);
  needProof(scope, input.proof);
  const { tx, actor } = scope;
  const asked = await waitingOne(scope, input.id);
  const given = checkWish({ ...input, reason: asked.reason });
  if (given.hours > asked.hours) throw new AppError('support.hours');
  if (given.scope === 'write' && asked.scope === 'read') throw new AppError('support.scope');
  const data = { status: 'open', hours: given.hours, scope: given.scope } as const;
  const { count } = await tx.supportAccess.updateMany({
    where: { id: asked.id, status: 'requested' },
    data: { ...data, decidedById: actor.id },
  });
  // The person of our support took the request back a moment ago.
  if (count === 0) throw new AppError('support.over');
  await writeAudit(scope, {
    action: 'support_access.accept',
    targetType: 'SupportAccess',
    targetId: asked.id,
    before: { status: 'requested', hours: asked.hours, scope: asked.scope },
    after: { ...data, person: asked.staffName },
  });
}

export async function refuseSupport(scope: TenantScope, id: string): Promise<void> {
  await startDeciding(scope);
  const asked = await waitingOne(scope, id);
  const { count } = await scope.tx.supportAccess.updateMany({
    where: { id: asked.id, status: 'requested' },
    data: { status: 'refused', decidedById: scope.actor.id },
  });
  if (count === 0) throw new AppError('support.over');
  await writeAudit(scope, {
    action: 'support_access.refuse',
    targetType: 'SupportAccess',
    targetId: asked.id,
    before: { status: 'requested' },
    after: { status: 'refused', person: asked.staffName },
  });
}

/** Opens the business for one person of our support, who takes it later. One such at a time. */
export async function openSupport(
  scope: TenantScope,
  input: { hours: number; scope: SupportScope | string; reason: string; proof?: Proof },
): Promise<string> {
  await startDeciding(scope);
  needProof(scope, input.proof);
  const given = checkWish(input);
  const { tx, actor, businessId } = scope;
  const untaken = await tx.supportAccess.count({
    where: { status: 'open', staffId: null, endsAt: { gt: new Date() } },
  });
  if (untaken > 0) throw new AppError('support.open_already');
  const { id } = await tx.supportAccess.create({
    data: { businessId, status: 'open', ...given, decidedById: actor.id },
    select: { id: true },
  });
  await writeAudit(scope, {
    action: 'support_access.open',
    targetType: 'SupportAccess',
    targetId: id,
    after: given,
  });
  return id;
}

/** Closing must be easy: no proof. A visit that runs at this moment sees nothing more. */
export async function endSupport(scope: TenantScope, id: string): Promise<void> {
  await startDeciding(scope);
  const { tx, actor } = scope;
  const row = isId(id) ? await tx.supportAccess.findFirst({ where: { id }, select: ROW }) : null;
  if (!row || row.status === 'requested') throw new AppError('not_found');
  const { count } = await tx.supportAccess.updateMany({
    where: { id: row.id, status: 'open', endsAt: { gt: new Date() } },
    data: { status: 'ended', endedByType: actor.type, endedById: actor.id },
  });
  if (count === 0) throw new AppError('support.over');
  await writeAudit(scope, {
    action: 'support_access.end',
    targetType: 'SupportAccess',
    targetId: row.id,
    before: { status: 'open' },
    after: { status: 'ended', person: row.staffName },
  });
}
