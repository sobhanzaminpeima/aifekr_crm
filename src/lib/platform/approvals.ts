import { z } from 'zod';
import { writePlatformAudit } from '@/lib/audit';
import { Prisma, type PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { cleanLine } from '@/lib/text/normalize';
import { infoOfPlatform, type PlatformAction } from './actions';
import { alertStaff, staffIdsOf } from './alerts';
import { authorizePlatform } from './authorize';
import type { PlatformProof } from './proof';

/** An answer must come, and the action be done, within this time. */
export const APPROVAL_HOURS = 24;
const MIN_REASON = 3;
const MAX_REASON = 500;

/** Exactly what will be done. Another target or other details need another approval. */
export type Wanted = {
  action: PlatformAction;
  targetType: string;
  targetId: string;
  details?: Record<string, string | number | boolean | null>;
};

const describe = ({ action, targetType, targetId, details = {} }: Wanted) => ({
  action,
  targetType,
  targetId,
  details,
});

/**
 * Asks the others for a yes. The person must be allowed to do the action. Asking again for the same
 * while one waits gives the older one.
 */
export async function askApproval(
  scope: PlatformScope,
  wanted: Wanted,
  reasonTyped: string,
  proof?: PlatformProof,
): Promise<string> {
  const me = await authorizePlatform(scope, wanted.action, proof);
  if (!infoOfPlatform(wanted.action).second) throw new AppError('approval.not_needed');
  const reason = cleanLine(reasonTyped);
  if (reason.length < MIN_REASON || reason.length > MAX_REASON) {
    throw new AppError('approval.reason');
  }
  const found = await findMine(scope, me.staffId, wanted, Prisma.sql`('waiting', 'approved')`);
  if (found) return found.id;
  const { tx, actor } = scope;
  const { id } = await tx.platformApproval.create({
    data: {
      ...describe(wanted),
      reason,
      requestedById: me.staffId,
      expiresAt: new Date(Date.now() + APPROVAL_HOURS * 60 * 60 * 1000),
    },
    select: { id: true },
  });
  await writePlatformAudit(
    { tx, actor },
    {
      action: 'approval.ask',
      targetType: 'PlatformApproval',
      targetId: id,
      after: { ...describe(wanted), reason },
    },
  );
  const others = await staffIdsOf(scope, { except: me.staffId });
  await alertStaff(scope, others, 'approval_waiting', { person: me.name });
  return id;
}

/** Says yes or no to the wish of a colleague. The database refuses the own one once more. */
export async function decideApproval(
  scope: PlatformScope,
  { id, yes }: { id: string; yes: boolean },
  proof?: PlatformProof,
): Promise<void> {
  const me = await authorizePlatform(scope, 'approval.decide', proof);
  if (me.isEmergency) throw new AppError('access.denied');
  const { tx, actor } = scope;
  const row = z.uuid().safeParse(id).success
    ? await tx.platformApproval.findUnique({ where: { id } })
    : null;
  if (!row) throw new AppError('not_found');
  if (row.requestedById === me.staffId) throw new AppError('approval.own');
  const status = yes ? 'approved' : 'refused';
  const { count } = await tx.platformApproval.updateMany({
    where: { id, status: 'waiting', expiresAt: { gt: new Date() } },
    data: { status },
  });
  if (count === 0) throw new AppError('approval.over');
  await writePlatformAudit(
    { tx, actor },
    {
      action: `approval.${yes ? 'approve' : 'refuse'}`,
      targetType: 'PlatformApproval',
      targetId: id,
      after: { action: row.action, targetType: row.targetType, targetId: row.targetId, status },
    },
  );
  await alertStaff(scope, [row.requestedById], 'approval_decided', { person: me.name });
}

/** Takes the own wish back, also after a yes. False: it was over already. */
export async function withdrawApproval(scope: PlatformScope, id: string): Promise<boolean> {
  const me = await authorizePlatform(scope, 'approval.view');
  if (!z.uuid().safeParse(id).success) throw new AppError('not_found');
  const { tx, actor } = scope;
  const { count } = await tx.platformApproval.updateMany({
    where: { id, requestedById: me.staffId, status: { in: ['waiting', 'approved'] } },
    data: { status: 'withdrawn' },
  });
  if (count === 0) return false;
  await writePlatformAudit(
    { tx, actor },
    { action: 'approval.withdraw', targetType: 'PlatformApproval', targetId: id },
  );
  return true;
}

type Mine = { id: string; status: string };
/** The newest one of this person for exactly this. */
async function findMine(
  { tx }: PlatformScope,
  staffId: string,
  wanted: Wanted,
  statuses: Prisma.Sql,
): Promise<Mine | undefined> {
  const { action, targetType, targetId, details } = describe(wanted);
  const [row] = await tx.$queryRaw<Mine[]>`
    select "id"::text, "status"::text from "PlatformApproval"
    where "requestedById" = ${staffId}::uuid and "action" = ${action}
      and "targetType" = ${targetType} and "targetId" = ${targetId}
      and "details" = ${JSON.stringify(details)}::jsonb
      and "status"::text in ${statuses} and "expiresAt" > clock_timestamp()
    order by "id" desc limit 1`;
  return row;
}

/**
 * In the service of a `second` action, after authorizePlatform() and in the same transaction. While
 * nobody else is there, one person is enough. Otherwise it uses up the yes of the second person, or
 * throws "approval.needed". Returns the id of the approval for the audit entry.
 */
export async function useApproval(scope: PlatformScope, wanted: Wanted): Promise<string | null> {
  const { tx, actor } = scope;
  const found = await findMine(scope, actor.id, wanted, Prisma.sql`('approved')`);
  if (!found) {
    if (await scope.secondPersonExists()) throw new AppError('approval.needed');
    return null;
  }
  const { count } = await tx.platformApproval.updateMany({
    where: { id: found.id, status: 'approved' },
    data: { status: 'used' },
  });
  // Another request was faster with the same yes.
  if (count === 0) throw new AppError('approval.needed');
  return found.id;
}
