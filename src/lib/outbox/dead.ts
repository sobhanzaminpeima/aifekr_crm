import { writeAudit } from '@/lib/audit';
import type { TenantScope } from '@/lib/db';

/** What a person needs to decide about a dead event. The payload stays in the database. */
export const readDeadEvent = ({ tx }: TenantScope, id: string) =>
  tx.outboxEvent.findFirst({
    where: { id, status: 'dead' },
    select: { id: true, topic: true, attempts: true, lastError: true, createdAt: true },
  });

/**
 * Gives a dead event all its attempts again. False when it is not dead, for example because
 * somebody else was faster. The audit log keeps why it was dead and who wanted it back.
 */
export async function retryDeadEvent(scope: TenantScope, id: string): Promise<boolean> {
  const event = await readDeadEvent(scope, id);
  if (!event) return false;
  const count = await scope.tx.$executeRaw`
    update "OutboxEvent"
    set "status" = 'pending', "attempts" = 0, "nextAttemptAt" = now(), "updatedAt" = now()
    where "id" = ${id}::uuid and "status" = 'dead'`;
  if (count === 0) return false;
  await writeAudit(scope, {
    action: 'outbox_event.retry',
    targetType: 'OutboxEvent',
    targetId: id,
    before: { status: 'dead', attempts: event.attempts, lastError: event.lastError },
    after: { status: 'pending', attempts: 0 },
  });
  return true;
}
