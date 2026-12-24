import { z } from 'zod';
import { readLog } from '@/lib/audit/search';
import { Prisma, type PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { authorizePlatform } from '@/lib/platform/authorize';
import type { PlatformProof } from '@/lib/platform/proof';
import { endStaffSessions, liveStaffSessions } from '@/lib/platform/session';
import { platformNames } from './audit';

const DAY = 24 * 60 * 60 * 1000;
/** The page looks back this far. The search of the log has no limit. */
export const DAYS_SHOWN = 30;
const SIGN_INS = 20;
const ALERTS = 20;
const EMERGENCY = 10;
const COUNTERS = 20;
/** A counter below this says nothing: everybody types something wrong now and then. */
const MANY = 5;

type AlertRow = { kind: string; data: unknown; createdAt: Date; people: string[] };

/** Everything on the page of security. Only reading. */
export async function securityOverview(scope: PlatformScope) {
  const me = await authorizePlatform(scope, 'security.view');
  const { tx } = scope;
  const from = new Date(Date.now() - DAYS_SHOWN * DAY);
  const [today] = await tx.$queryRaw<{ good: number; bad: number }[]>`
    select count(*) filter (where "action" = 'platform_sign_in.success')::int as good,
      count(*) filter (where "action" <> 'platform_sign_in.success')::int as bad
    from "PlatformAuditLog"
    where "createdAt" > now() - interval '24 hours'
      and split_part("action", '.', 1) = 'platform_sign_in'`;
  const { rows: signIns } = await readLog(scope, 'platform', Prisma.sql`true`, {
    areas: ['platform_sign_in'],
    from,
    limit: SIGN_INS,
  });
  const sessions = await liveStaffSessions(tx);
  const people = await tx.platformStaff.findMany({
    where: { id: { in: [...new Set(sessions.map(({ staffId }) => staffId))] } },
    select: { id: true, name: true, role: true, isEmergency: true },
  });
  // One alert to many people is one line here.
  const alerts = await tx.$queryRaw<AlertRow[]>`
    select a."kind", a."data", a."createdAt", array_agg(p."name" order by p."name") as people
    from "PlatformAlert" a join "PlatformStaff" p on p."id" = a."staffId"
    where a."createdAt" > ${from.toISOString()}::timestamptz
    group by a."kind", a."data", a."createdAt"
    order by a."createdAt" desc, a."kind" limit ${ALERTS}`;
  const emergency = await tx.platformSession.findMany({
    where: { staff: { isEmergency: true } },
    select: { id: true, name: true, address: true, createdAt: true, endedAt: true },
    orderBy: { createdAt: 'desc' },
    take: EMERGENCY,
  });
  // The key is a keyed hash: it does not say who or where, and is not shown either.
  const counters = await tx.$queryRaw<{ count: number; expiresAt: Date }[]>`
    select "count", "expiresAt" from "PlatformRateCount"
    where "expiresAt" > clock_timestamp() and "count" >= ${MANY}
    order by "count" desc, "expiresAt" desc limit ${COUNTERS}`;
  return {
    canEndSessions: me.role === 'owner',
    today: today!,
    signIns,
    names: await platformNames(scope, signIns),
    sessions: sessions.map((session) => ({
      ...session,
      person: people.find(({ id }) => id === session.staffId)!,
    })),
    alerts,
    // A session that nobody has used for a while is over without an end in the row.
    emergency: emergency.map((row) => ({
      ...row,
      isLive: sessions.some(({ sessionId }) => sessionId === row.id),
    })),
    counters,
  };
}
export type SecurityOverview = Awaited<ReturnType<typeof securityOverview>>;

/**
 * Signs somebody of us out of one session. The catalogue also names the technical role; here only an
 * owner may, because otherwise a colleague could keep the owners out.
 */
export async function endColleagueSession(
  scope: PlatformScope,
  sessionId: string,
  proof: PlatformProof | undefined,
): Promise<void> {
  const me = await authorizePlatform(scope, 'security.end_session', proof);
  if (me.role !== 'owner') throw new AppError('access.denied');
  const row = z.uuid().safeParse(sessionId).success
    ? await scope.tx.platformSession.findUnique({
        where: { id: sessionId },
        select: { staffId: true },
      })
    : null;
  if (!row) throw new AppError('not_found');
  const reason = row.staffId === me.staffId ? 'sign_out' : 'by_colleague';
  const ended = await endStaffSessions(scope, row.staffId, reason, { only: sessionId });
  if (ended === 0) throw new AppError('not_found');
}
