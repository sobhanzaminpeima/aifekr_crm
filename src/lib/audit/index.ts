import type { TenantScope } from '@/lib/db';
import { redact } from './redact';

export type AuditEntry = {
  /** What happened, for example "contact.update". */
  action: string;
  targetType: string;
  targetId: string;
  before?: unknown;
  after?: unknown;
};

/** Written in the transaction of the change: both are saved, or neither. */
export async function writeAudit(scope: TenantScope, entry: AuditEntry): Promise<void> {
  await scope.tx.auditLog.create({
    data: {
      businessId: scope.businessId,
      actorType: scope.actor.type,
      actorId: scope.actor.id,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId,
      before: redact(entry.before),
      after: redact(entry.after),
    },
    select: { id: true },
  });
}
