import { writePlatformAudit } from '@/lib/audit';
import { database, type PlatformScope } from '@/lib/db';
import { retryDeadEvent } from '@/lib/outbox/dead';
import { authorizePlatform } from '../authorize';
import type { PlatformProof } from '../proof';

const AT_ONCE = 100;

/**
 * Gives events that failed at every attempt another chance, but not the ones that a restore held back.
 * Each one is once in the log of its business.
 */
export async function retryDead(scope: PlatformScope, proof?: PlatformProof): Promise<number> {
  await authorizePlatform(scope, 'jobs.retry', proof);
  const db = database();
  const { events } = await db.deadOutboxEvents(AT_ONCE);
  let retried = 0;
  for (const { businessId, eventId } of events) {
    const done = await db.withTenant({ businessId, actor: scope.actor }, (own) =>
      retryDeadEvent(own, eventId, true),
    );
    if (done) retried += 1;
  }
  await writePlatformAudit(scope, {
    action: 'jobs.retry',
    targetType: 'OutboxEvent',
    targetId: 'dead',
    after: { count: retried },
  });
  return retried;
}

const DAY = 24 * 60 * 60 * 1000;
/** For the page of the health: what is open, what was, and which errors nobody expected. */
export async function readIncidents(scope: PlatformScope) {
  await authorizePlatform(scope, 'health.view');
  const { tx } = scope;
  const rows = await tx.operationIncident.findMany({ orderBy: { openedAt: 'desc' }, take: 30 });
  const errors = await tx.operationError.groupBy({
    by: ['source', 'code'],
    where: { hour: { gte: new Date(Date.now() - 7 * DAY) } },
    _sum: { count: true },
    _max: { hour: true },
    orderBy: { _sum: { count: 'desc' } },
    take: 30,
  });
  return {
    open: rows.filter((row) => !row.resolvedAt),
    past: rows.filter((row) => row.resolvedAt),
    errors: errors.map(({ source, code, _sum, _max }) => ({
      source,
      code,
      count: _sum.count ?? 0,
      last: _max.hour,
    })),
  };
}
