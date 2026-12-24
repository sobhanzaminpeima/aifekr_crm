import type { Actor, BusinessClient, PlatformScope, TenantScope } from '@/lib/db';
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
  // createMany asks for nothing back: our support may add to this log, but not read it.
  await scope.tx.auditLog.createMany({
    data: [{ businessId: scope.businessId, ...rowOf(scope.actor, entry) }],
  });
}

/** For work of the platform on one business: the line goes into the log that its owner reads too. */
export async function writeBusinessAudit(
  { actor }: Pick<PlatformScope, 'actor'>,
  own: Pick<BusinessClient, 'auditLog'>,
  businessId: string,
  entry: AuditEntry,
): Promise<void> {
  await own.auditLog.createMany({ data: [{ businessId, ...rowOf(actor, entry) }] });
}

type PlatformAuditScope = { actor: Actor; tx: Pick<PlatformScope['tx'], 'platformAuditLog'> };

/** The same for work of the platform and for the sign-in, which belong to no business. */
export async function writePlatformAudit(
  scope: PlatformAuditScope,
  entry: AuditEntry,
): Promise<void> {
  // createMany asks for nothing back: the application may add to this log, but not read it.
  await scope.tx.platformAuditLog.createMany({ data: [rowOf(scope.actor, entry)] });
}
