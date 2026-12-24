import type { PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { askApproval, useApproval as consumeApproval, type Wanted } from '@/lib/platform/approvals';
import { authorizePlatform } from '@/lib/platform/authorize';
import type { PlatformProof } from '@/lib/platform/proof';
import { keepingOwner } from '@/lib/staff/last-owner';
import { isTypedRight } from '@/lib/text/typed';
import {
  checkReason,
  openForWork,
  openUnlessClosed,
  writeBoth,
  type OpenBusiness,
  type Outcome,
} from './open';

/** Nobody of us stays inside a business that its own people cannot enter. */
async function endSupportIn(scope: PlatformScope, businessId: string): Promise<number> {
  const open = await scope.tx.supportAccess.findMany({
    where: { businessId, status: { in: ['open', 'requested'] } },
    select: { id: true },
  });
  for (const { id } of open) await scope.endSupport(id);
  return open.length;
}

/** The people lose their access in the same moment, because every page asks for the status. */
async function shut(
  scope: PlatformScope,
  business: OpenBusiness,
  status: 'suspended' | 'closed',
  after: object,
) {
  const { id, own } = business;
  await own.business.update({ where: { id }, data: { status }, select: { id: true } });
  const supportEnded = await endSupportIn(scope, id);
  await scope.alertOwners(id, `business_${status}`, {});
  await writeBoth(scope, business, {
    action: status === 'closed' ? 'business.close' : 'business.suspend',
    before: { status: business.status },
    after: { status, supportEnded, ...after },
  });
}

/** The work itself, also for a mass action. Whoever calls it has asked for the right. */
export async function suspendOne(
  scope: PlatformScope,
  id: string,
  reason: string,
): Promise<Outcome> {
  const business = await openUnlessClosed(scope, id);
  if (business.status === 'suspended') return 'skipped';
  await shut(scope, business, 'suspended', { reason });
  return 'done';
}

/** Nobody of the business gets in any more. Everything they wrote stays. */
export async function suspendBusiness(
  scope: PlatformScope,
  { id, reason }: { id: string; reason: string },
  proof?: PlatformProof,
): Promise<void> {
  await authorizePlatform(scope, 'business.suspend', proof);
  if ((await suspendOne(scope, id, checkReason(reason))) === 'skipped') {
    throw new AppError('business.already');
  }
}

/** Opens a suspended business again. A closed one only by who may close. */
export async function reopenBusiness(
  scope: PlatformScope,
  { id, reason: typed }: { id: string; reason: string },
  proof?: PlatformProof,
): Promise<void> {
  await authorizePlatform(scope, 'business.suspend', proof);
  const reason = checkReason(typed);
  const business = await openForWork(scope, id);
  if (business.status === 'active') throw new AppError('business.already');
  if (business.status === 'closed') await authorizePlatform(scope, 'business.close', proof);
  // The database refuses a business without an active owner.
  await keepingOwner(
    business.own.business.update({
      where: { id },
      data: { status: 'active' },
      select: { id: true },
    }),
  );
  await scope.alertOwners(id, 'business_opened', {});
  await writeBoth(scope, business, {
    action: 'business.open',
    before: { status: business.status },
    after: { status: 'active', reason },
  });
}

const wantedClose = (id: string): Wanted => ({
  action: 'business.close',
  targetType: 'Business',
  targetId: id,
});

/** Asks a colleague for the yes that closing needs. */
export async function askToClose(
  scope: PlatformScope,
  { id, reason }: { id: string; reason: string },
  proof?: PlatformProof,
): Promise<void> {
  await authorizePlatform(scope, 'business.close', proof);
  const business = await openUnlessClosed(scope, id);
  await askApproval(scope, wantedClose(business.id), reason, proof);
}

/** What this person still needs before closing: nothing, a yes, or an answer that is awaited. */
export async function closingState(
  scope: PlatformScope,
  id: string,
): Promise<'free' | 'needed' | 'waiting' | 'approved'> {
  const mine = await scope.tx.platformApproval.findFirst({
    where: {
      ...wantedClose(id),
      requestedById: scope.actor.id,
      status: { in: ['waiting', 'approved'] },
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: 'desc' },
    select: { status: true },
  });
  if (mine) return mine.status === 'approved' ? 'approved' : 'waiting';
  return (await scope.secondPersonExists()) ? 'needed' : 'free';
}

/** The end of a contract. The data stays until its own rules delete it. */
export async function closeBusiness(
  scope: PlatformScope,
  input: { id: string; typed: string; reason: string },
  proof?: PlatformProof,
): Promise<void> {
  await authorizePlatform(scope, 'business.close', proof);
  const reason = checkReason(input.reason);
  const business = await openForWork(scope, input.id);
  if (business.status === 'closed') throw new AppError('business.already');
  if (!isTypedRight(input.typed, business.name)) throw new AppError('business.typed');
  const approvalId = await consumeApproval(scope, wantedClose(business.id));
  await shut(scope, business, 'closed', { reason, approvalId });
}
