import { accessOf } from '@/lib/access';
import type { Sessions } from '@/lib/accounts/session';
import { checkProof, type Proof } from '@/lib/accounts/proof';
import { raiseAlert } from '@/lib/alerts';
import { writeAudit } from '@/lib/audit';
import type { Database, TenantContext, TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { lockBusiness } from '@/lib/business/lock';
import { fitPlan, requireRoomForMembers } from '@/lib/plans/limits';
import { withdrawTooWide } from './invitations';
import { keepingOwner } from './last-owner';
import { findMember, type StaffMember } from './people';
import {
  columnsOf,
  isPowerful,
  placeForAudit,
  requireGiving,
  resolvePlace,
  samePlace,
  type FullPlace,
  type WantedPlace,
} from './place';
import { giveRecords, TRANSFER_KINDS } from './transfer';
import { startWork } from './work';

export async function businessName({ tx, businessId }: TenantScope): Promise<string> {
  const { name } = await tx.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { name: true },
  });
  return name;
}

const keyOf = ({ businessId }: TenantScope, id: string) => ({
  businessId_id: { businessId, id },
});

async function saveBranches({ tx, businessId }: TenantScope, id: string, place: FullPlace) {
  await tx.membershipBranch.deleteMany({ where: { membershipId: id } });
  if (place.branches === 'all') return;
  await tx.membershipBranch.createMany({
    data: place.branches.map((branchId) => ({ businessId, membershipId: id, branchId })),
  });
}

async function editable(scope: TenantScope, memberId: string) {
  const { access } = await startWork(scope, 'staff.edit');
  const member = await findMember(scope, access, memberId, 'staff.edit');
  // Seen, but with more than the own: a manager cannot touch an owner.
  if (!member.canEdit) throw new AppError('access.more_than_own');
  return { access, member };
}

/** The person can do less now, so invitations that only the old place allowed are taken back. */
async function recheckInvitations(scope: TenantScope, userId: string) {
  const access = await accessOf({ ...scope, actor: { type: 'user', id: userId } });
  await withdrawTooWide(scope, userId, access);
}

/** Another role, other branches or another range of records. It counts from the next request. */
export async function changePlace(
  scope: TenantScope,
  { memberId, place: wanted, proof }: { memberId: string; place: WantedPlace; proof?: Proof },
): Promise<void> {
  const { access, member } = await editable(scope, memberId);
  const place = await resolvePlace(scope, wanted);
  requireGiving(access, place);
  if (samePlace(member.place, place)) return;
  requireProofOf(scope, proof);
  await keepingOwner(
    scope.tx.membership.update({
      where: keyOf(scope, member.id),
      data: columnsOf(place),
      select: { id: true },
    }),
  );
  await saveBranches(scope, member.id, place);
  await writeAudit(scope, {
    action: 'member.change_place',
    targetType: 'Membership',
    targetId: member.id,
    before: placeForAudit(member.place),
    after: placeForAudit(place),
  });
  await recheckInvitations(scope, member.userId);
  if (!member.isActive) return;
  const business = await businessName(scope);
  const isNewOwner = place.role === 'owner' && member.place.role !== 'owner';
  await raiseAlert(scope, member.userId, isNewOwner ? 'ownership_received' : 'role_changed', {
    business,
  });
}

function requireProofOf(scope: TenantScope, proof: Proof | undefined): void {
  if (!proof) throw new AppError('proof.needed');
  checkProof(scope, proof);
}

/**
 * Closes the access of a member and gives the records to a colleague, both or neither. After that it
 * ends the sessions in this business. A second call for the same member only does this last part, so
 * it is safe to repeat.
 */
export async function closeAccess(
  { db, signOutOf }: { db: Pick<Database, 'withTenant'>; signOutOf: Sessions['signOutOf'] },
  { businessId, actor }: TenantContext,
  { memberId, receiverId, proof }: { memberId: string; receiverId: string; proof?: Proof },
  kinds = TRANSFER_KINDS,
): Promise<void> {
  const userId = await db.withTenant({ businessId, actor }, async (scope) => {
    const { access, member } = await editable(scope, memberId);
    requireProofOf(scope, proof);
    if (!member.isActive) return member.userId;
    await lockBusiness(scope);

    const receiver = await findReceiver(() => findMember(scope, access, receiverId, 'staff.edit'));
    const given = await giveRecords(scope, { from: member.userId, to: receiver.userId }, kinds);
    await keepingOwner(
      scope.tx.membership.update({
        where: keyOf(scope, member.id),
        data: { status: 'inactive', deactivatedAt: new Date(), recordsToId: receiver.id },
        select: { id: true },
      }),
    );
    await withdrawTooWide(scope, member.userId, null);
    // Somebody who could only look because of the plan takes the free place.
    await fitPlan(scope);
    await writeAudit(scope, {
      action: 'member.close_access',
      targetType: 'Membership',
      targetId: member.id,
      before: { status: 'active' },
      after: { status: 'inactive', recordsTo: receiver.id, given },
    });
    await raiseAlert(scope, member.userId, 'access_closed', {
      business: await businessName(scope),
    });
    return member.userId;
  });
  await signOutOf(businessId, userId, actor);
}

/** Somebody whom one does not see is as wrong as somebody who does not exist. */
async function findReceiver(find: () => Promise<StaffMember>): Promise<StaffMember> {
  try {
    return await find();
  } catch (error) {
    if (error instanceof AppError && error.code === 'not_found') {
      throw new AppError('staff.wrong_receiver');
    }
    throw error;
  }
}

/** Opens the access again with the old place, when the plan has room. The records stay away. */
export async function openAccess(
  scope: TenantScope,
  { memberId, proof }: { memberId: string; proof?: Proof },
): Promise<void> {
  const { member } = await editable(scope, memberId);
  if (member.isActive) return;
  const { place } = member;
  if (member.roleGone) throw new AppError('staff.role_gone');
  if (place.branches !== 'all' && place.branches.length === 0) {
    throw new AppError('staff.branches_gone');
  }
  if (isPowerful(place)) requireProofOf(scope, proof);
  await scope.tx.membership.update({
    where: keyOf(scope, member.id),
    data: { status: 'active', deactivatedAt: null, recordsToId: null },
    select: { id: true },
  });
  await requireRoomForMembers(scope);
  await fitPlan(scope);
  await writeAudit(scope, {
    action: 'member.open_access',
    targetType: 'Membership',
    targetId: member.id,
    before: { status: 'inactive' },
    after: { status: 'active', ...placeForAudit(place) },
  });
  await raiseAlert(scope, member.userId, 'access_opened', {
    business: await businessName(scope),
  });
}

/** Makes an active colleague the owner and the acting owner a manager, in one step. */
export async function transferOwnership(
  scope: TenantScope,
  { memberId, proof }: { memberId: string; proof?: Proof },
): Promise<void> {
  const { access } = await startWork(scope, 'ownership.transfer');
  const next = await findMember(scope, access, memberId);
  requireProofOf(scope, proof);
  const canReceive = await scope.tx.membership.count({
    where: { id: next.id, status: 'active', user: { status: 'active' } },
  });
  if (next.isSelf || canReceive === 0) throw new AppError('staff.wrong_receiver');

  const whole = { customRoleId: null, branches: 'all', ownOnly: false } as const;
  const business = await businessName(scope);
  // First the new owner, so that there is one at every moment.
  if (next.place.role !== 'owner') {
    const place: FullPlace = { ...whole, role: 'owner' };
    await scope.tx.membership.update({
      where: keyOf(scope, next.id),
      data: columnsOf(place),
      select: { id: true },
    });
    await saveBranches(scope, next.id, place);
    await raiseAlert(scope, next.userId, 'ownership_received', { business });
  }
  await keepingOwner(
    scope.tx.membership.update({
      where: keyOf(scope, access.membershipId),
      data: columnsOf({ ...whole, role: 'manager' }),
      select: { id: true },
    }),
  );
  await recheckInvitations(scope, access.userId);
  await writeAudit(scope, {
    action: 'ownership.transfer',
    targetType: 'Membership',
    targetId: next.id,
    before: { ...placeForAudit(next.place), owner: access.membershipId },
    after: { role: 'owner', owner: next.id, formerOwnerRole: 'manager' },
  });
  await raiseAlert(scope, access.userId, 'role_changed', { business });
}
