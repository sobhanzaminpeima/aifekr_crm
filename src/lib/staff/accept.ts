import { writeAudit } from '@/lib/audit';
import type { Database } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { requireRoomForMembers } from '@/lib/plans/limits';

/**
 * The invited person says yes. The place is exactly the invited one. An invitation for another number,
 * an old one and one that does not exist give the same answer.
 */
export async function acceptInvitation(
  db: Pick<Database, 'withTenant' | 'invitationsOf'>,
  { invitationId, userId }: { invitationId: string; userId: string },
): Promise<{ businessId: string; membershipId: string }> {
  const waiting = await db.invitationsOf(userId);
  const businessId = waiting.find((one) => one.invitationId === invitationId)?.businessId;
  if (!businessId) throw new AppError('not_found');
  const actor = { type: 'user', id: userId } as const;
  return db.withTenant({ businessId, actor }, async (scope) => {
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
    return { businessId, membershipId };
  });
}
