import { createHmac } from 'node:crypto';
import type { OperationCounts, Platform, PlatformScope } from '@/lib/db';
import { alertStaff, staffIdsOf } from '../alerts';

// Looks every minute for what a person must know. A problem opens one incident, which stays until the
// problem is gone. It goes two ways that do not need each other: an alert inside /admin, and a signed
// message to an address outside. What stops this program itself is seen by tools/outside-monitor.mjs.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const INCIDENTS = [
  'redis_down',
  'storage_down',
  'jobs_failed',
  'events_dead',
  'events_late',
  'channel_failed',
  'channel_late',
  'model_failing',
  'disk_low',
  'errors_many',
  'sign_in_attack',
  'backup_late',
  'backup_failed',
  'backup_small',
  'wal_late',
  'files_failed',
  'drill_late',
  'drill_failed',
] as const;
export type IncidentKey = (typeof INCIDENTS)[number];
export const isIncident = (key: string): key is IncidentKey =>
  (INCIDENTS as readonly string[]).includes(key);

type Report = { ok: boolean; createdAt: Date; reason: string | null } | null;
export type Seen = {
  now: Date;
  services: Record<string, 'ok' | 'down'>;
  /** null: nobody has counted lately. */
  jobsFailed: number | null;
  eventsDead: number;
  oldestEvent: Date | null;
  counts: OperationCounts;
  /** Share of the disk that is free. null: unknown. */
  diskFree: number | null;
  /** Unexpected errors of the last hour or two. */
  errors: number;
  /** Refused proofs of customers and of our people within the last 15 minutes. */
  signInsRefused: number;
  backup: Report;
  /** The stream of changes. Before the first whole copy there is none, and backup_late says it. */
  wal: Report;
  files: Report;
  drill: Report;
  /** The oldest report that counts as the start of the watch: without a backup there is none. */
  watchedSince: Date;
};
export type Problem = { key: IncidentKey; data: Record<string, number> };

/** What is wrong now. Only numbers go with it. */
export function problemsOf(seen: Seen): Problem[] {
  const { now, counts, backup, wal, files, drill } = seen;
  const age = (date: Date) => now.getTime() - date.getTime();
  const problems: Problem[] = [];
  const add = (key: IncidentKey, is: boolean, data: Problem['data'] = {}) => {
    if (is) problems.push({ key, data });
  };
  add('redis_down', seen.services.redis === 'down');
  add('storage_down', seen.services.storage === 'down');
  add('jobs_failed', (seen.jobsFailed ?? 0) > 0, { count: seen.jobsFailed ?? 0 });
  add('events_dead', seen.eventsDead > 0, { count: seen.eventsDead });
  const late = seen.oldestEvent ? age(seen.oldestEvent) : 0;
  add('events_late', late > 15 * MINUTE, { minutes: Math.round(late / MINUTE) });
  add('channel_failed', counts.channelFailed >= 5, { count: counts.channelFailed });
  add('channel_late', counts.receiptsLate > 0, { count: counts.receiptsLate });
  add('model_failing', counts.agentRuns >= 5 && counts.agentFailed / counts.agentRuns >= 0.2, {
    count: counts.agentFailed,
  });
  add('disk_low', seen.diskFree !== null && seen.diskFree < 0.1, {
    percent: Math.round((seen.diskFree ?? 0) * 100),
  });
  add('errors_many', seen.errors >= 20, { count: seen.errors });
  add('sign_in_attack', seen.signInsRefused >= 50, { count: seen.signInsRefused });

  const hoursOf = (report: Report) =>
    Math.round(age(report?.createdAt ?? seen.watchedSince) / HOUR);
  add('backup_late', age(backup?.createdAt ?? seen.watchedSince) > 26 * HOUR, {
    hours: hoursOf(backup),
  });
  if (backup && !backup.ok) add(backup.reason === 'small' ? 'backup_small' : 'backup_failed', true);
  // Also when none has ever come: a program that cannot start reports nothing.
  const quiet = age(wal?.createdAt ?? seen.watchedSince);
  add('wal_late', wal?.ok === false || quiet > 30 * MINUTE, {
    minutes: Math.round(quiet / MINUTE),
  });
  // Every hour there is one. A copy that hangs leaves the last good report as it is.
  add('files_failed', files?.ok === false || age(files?.createdAt ?? seen.watchedSince) > 3 * HOUR);
  add('drill_late', age(drill?.createdAt ?? seen.watchedSince) > 8 * DAY, {
    hours: hoursOf(drill),
  });
  add('drill_failed', drill !== null && !drill.ok);
  return problems;
}

/** Reads the rest from the database. The worker brings what only it knows. */
export async function look(
  scope: PlatformScope,
  outside: Pick<Seen, 'services' | 'jobsFailed' | 'eventsDead' | 'diskFree'>,
): Promise<Seen> {
  const { tx } = scope;
  const [clock] = await tx.$queryRaw<{ now: Date; since: Date; errors: number; refused: number }[]>`
    select clock_timestamp() as "now",
      coalesce((select min("createdAt") from "PlatformStaff"), clock_timestamp()) as since,
      coalesce((select sum("count") from "OperationError"
        where "hour" >= date_trunc('hour', clock_timestamp()) - interval '1 hour'), 0)::int as errors,
      (select count(*) from "PlatformAuditLog"
        where "createdAt" > clock_timestamp() - interval '15 minutes'
          and split_part("action", '.', 1) in ('sign_in', 'platform_sign_in', 'recovery')
          and split_part("action", '.', 2) not in ('success', 'first_proof'))::int as refused`;
  const latest = (kind: string) =>
    tx.operationReport.findFirst({
      where: { kind },
      orderBy: { createdAt: 'desc' },
      select: { ok: true, createdAt: true, reason: true },
    });
  return {
    ...outside,
    now: clock!.now,
    watchedSince: clock!.since,
    errors: clock!.errors,
    signInsRefused: clock!.refused,
    oldestEvent: (await scope.waitingEvents()).oldest,
    counts: await scope.operationCounts(),
    backup: await latest('backup'),
    wal: await latest('wal'),
    files: await latest('files'),
    drill: await latest('drill'),
  };
}

/** Opens, refreshes and closes incidents, and tells our people about new ones. */
export async function settle(scope: PlatformScope, problems: readonly Problem[], now: Date) {
  const { tx } = scope;
  const open = await tx.operationIncident.findMany({ where: { resolvedAt: null } });
  const opened: IncidentKey[] = [];
  for (const { key, data } of problems) {
    const known = open.find((row) => row.key === key);
    if (known) {
      await tx.operationIncident.update({
        where: { id: known.id },
        data: { data, lastSeenAt: now },
      });
      continue;
    }
    const { count } = await tx.operationIncident.createMany({
      data: [{ key, data, openedAt: now, lastSeenAt: now, insideAt: now }],
      skipDuplicates: true,
    });
    if (count === 0) continue;
    opened.push(key);
    await alertStaff(
      scope,
      await staffIdsOf(scope, { roles: ['owner', 'technical'] }),
      'incident',
      {
        incident: key,
      },
    );
  }
  const gone = open.filter((row) => !problems.some(({ key }) => key === row.key));
  if (gone.length) {
    await tx.operationIncident.updateMany({
      where: { id: { in: gone.map(({ id }) => id) } },
      data: { resolvedAt: now },
    });
  }
  return { opened, resolved: gone.map(({ key }) => key) };
}

export type OutsideRoute = { url: string; secret: string };
/** What the receiver checks: the time and the body, signed with the shared secret. */
export const signatureOf = (secret: string, time: string, body: string) =>
  createHmac('sha256', secret).update(`${time}.${body}`).digest('hex');

const MAX_TRIES = 60;

/** The second way. What did not arrive is tried again with the next look, for about an hour. */
export async function tellOutside(
  platform: Platform,
  { url, secret }: OutsideRoute,
  signal: AbortSignal,
): Promise<{ sent: number; failed: number }> {
  const actor = { type: 'system', id: 'watch' } as const;
  const waiting = await platform.withPlatform(actor, ({ tx }) =>
    tx.operationIncident.findMany({
      where: { outsideAt: null, outsideTries: { lt: MAX_TRIES } },
      orderBy: { openedAt: 'asc' },
      take: 20,
    }),
  );
  let sent = 0;
  for (const row of waiting) {
    if (signal.aborted) break;
    const body = JSON.stringify({
      id: row.id,
      incident: row.key,
      openedAt: row.openedAt.toISOString(),
      resolvedAt: row.resolvedAt?.toISOString() ?? null,
    });
    const time = new Date().toISOString();
    const arrived = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      body,
      headers: {
        'Content-Type': 'application/json',
        'X-CRM-Time': time,
        'X-CRM-Signature': signatureOf(secret, time, body),
      },
      signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
    }).then(
      (answer) => answer.ok,
      () => false,
    );
    await platform.withPlatform(actor, ({ tx }) =>
      tx.operationIncident.update({
        where: { id: row.id },
        data: { outsideTries: { increment: 1 }, ...(arrived && { outsideAt: new Date() }) },
      }),
    );
    if (arrived) sent += 1;
  }
  return { sent, failed: waiting.length - sent };
}

/** Counted errors are for looking back a month, not for ever. */
export const dropOldErrors = ({ tx }: PlatformScope) =>
  tx.operationError.deleteMany({ where: { hour: { lt: new Date(Date.now() - 30 * DAY) } } });
