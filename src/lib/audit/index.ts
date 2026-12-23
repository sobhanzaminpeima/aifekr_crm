import type { Actor, PlatformScope, TenantScope } from '@/lib/db';
import { redact } from './redact';

export type AuditEntry = {
  /** What happened, for example "contact.update". */
  action: string;
  targetType: string;
  targetId: string;
  before?: unknown;
  after?: unknown;
};

const rowOf = (actor: Actor, entry: AuditEntry) => ({
  actorType: actor.type,
  actorId: actor.id,
  action: entry.action,
  targetType: entry.targetType,
  targetId: entry.targetId,
  before: redact(entry.before),
  after: redact(entry.after),
});

/** Written in the transaction of the change: both are saved, or neither. */
export async function writeAudit(scope: TenantScope, entry: AuditEntry): Promise<void> {
  await scope.tx.auditLog.create({
    data: { businessId: scope.businessId, ...rowOf(scope.actor, entry) },
    select: { id: true },
  });
}

/** The same for work of the platform, which belongs to no business. */
export async function writePlatformAudit(scope: PlatformScope, entry: AuditEntry): Promise<void> {
  await scope.tx.platformAuditLog.create({
    data: rowOf(scope.actor, entry),
    select: { id: true },
  });
}
