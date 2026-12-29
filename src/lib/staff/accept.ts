import { raiseAlert } from '@/lib/alerts';
import { writeAudit } from '@/lib/audit';
import type { Database, MemberRole } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { requireRoomForMembers } from '@/lib/plans/limits';
import { businessName } from './members';
import { openBranches, PLACE } from './place';
import { lockStaff } from './work';

type Mine = { invitationId: string; userId: string };

async function businessOf(db: Pick<Database, 'invitationsOf'>, { invitationId, userId }: Mine) {
  const waiting = await db.invitationsOf(userId);
  const businessId = waiting.find((one) => one.invitationId === invitationId)?.businessId;
  if (!businessId) throw new AppError('not_found');
  return businessId;
}

/**
 * The invited person says yes. The place is exactly the invited one. An invitation for another number,
 * an old one and one that does not exist give the same answer.
 */
export async function acceptInvitation(
  db: Pick<Database, 'withTenant' | 'invitationsOf'>,
  { invitationId, userId }: Mine,
): Promise<{ businessId: string; membershipId: string }> {
  const businessId = await businessOf(db, { invitationId, userId });
  const actor = { type: 'user', id: userId } as const;
  return db.withTenant({ businessId, actor }, async (scope) => {
    // Before the row of the invitation, in the same order as everything else that changes staff.
    await lockStaff(scope);
    const isFormer =
      (await scope.tx.membership.count({ where: { userId, status: 'inactive' } })) > 0;
    const [row] = await scope.tx.$queryRaw<{ membershipId: string; joined: boolean }[]>`
      select "membershipId"::text, "joined"
      from accept_invitation(${invitationId}::uuid, ${userId}::uuid)`;
    if (!row) throw new AppError('not_found');
    const { membershipId, joined } = row;
    if (joined) await requireRoomForMembers(scope);
    await writeAudit(scope, {
      action: 'invitation.accept',
      targetType: 'Invitation',
      targetId: invitationId,
      after: { membershipId, joined },
    });
    // The same news as when a manager opens the access again.
    if (joined && isFormer) {
      await raiseAlert(scope, userId, 'access_opened', { business: await businessName(scope) });
    }
    return { businessId, membershipId };
  });
}

/** The invited person says no. The business may ask again. */
export async function declineInvitation(
  db: Pick<Database, 'withTenant' | 'invitationsOf'>,
  { invitationId, userId }: Mine,
): Promise<void> {
  const businessId = await businessOf(db, { invitationId, userId });
  const actor = { type: 'user', id: userId } as const;
  await db.withTenant({ businessId, actor }, async (scope) => {
    await lockStaff(scope);
    const { count } = await scope.tx.invitation.updateMany({
      where: { id: invitationId, status: 'waiting' },
      data: { status: 'declined', endedAt: new Date() },
    });
    if (count === 0) throw new AppError('not_found');
    await writeAudit(scope, {
      action: 'invitation.decline',
      targetType: 'Invitation',
      targetId: invitationId,
      before: { status: 'waiting' },
      after: { status: 'declined' },
    });
  });
}

export type MyInvitation = {
  businessId: string;
  id: string;
  business: string;
  /** Who invited, when that person is still there and has a name. */
  from: string | null;
  role: MemberRole;
  roleName: string | null;
  /** null: all branches. */
  branches: string[] | null;
};

/**
 * What waits for this person, for the page /invite. It reads only these few words of each business:
 * the person is no member yet, so there is no authorize() here; the own phone number is the right.
 */
export async function myInvitations(
  db: Pick<Database, 'withTenant' | 'invitationsOf'>,
  userId: string,
): Promise<MyInvitation[]> {
  const actor = { type: 'user', id: userId } as const;
  const found: MyInvitation[] = [];
  for (const { invitationId, businessId } of await db.invitationsOf(userId)) {
    const one = await db.withTenant({ businessId, actor }, async ({ tx }) => {
      const row = await tx.invitation.findFirst({
        where: { id: invitationId, status: 'waiting' },
        select: { ...PLACE, createdByType: true, createdById: true },
      });
      // Taken back a moment ago, or its role was deleted: it cannot be accepted any more.
      if (!row || row.customRole?.deletedAt) return null;
      const { name } = await tx.business.findUniqueOrThrow({
        where: { id: businessId },
        select: { name: true },
      });
      const from =
        row.createdByType === 'user'
          ? await tx.membership.findFirst({
              where: { userId: row.createdById, status: 'active' },
              select: { user: { select: { name: true } } },
            })
          : null;
      return {
        id: invitationId,
        businessId,
        business: name,
        from: from?.user.name ?? null,
        role: row.role,
        roleName: row.customRole?.name ?? null,
        branches: row.branchScope === 'all' ? null : openBranches(row).map((branch) => branch.name),
      };
    });
    if (one) found.push(one);
  }
  return found;
}
