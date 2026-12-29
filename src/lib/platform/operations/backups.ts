import type { PlatformScope } from '@/lib/db';
import { authorizePlatform } from '../authorize';

const DAY = 24 * 60 * 60 * 1000;
export const REPORT_KINDS = ['backup', 'wal', 'files', 'drill', 'disk'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
/** How long a report of each kind counts. A restore is tested every week. */
const FRESH: Record<ReportKind, number> = {
  backup: 26 * 60 * 60 * 1000,
  wal: 30 * 60 * 1000,
  files: 26 * 60 * 60 * 1000,
  drill: 8 * DAY,
  disk: 2 * 60 * 60 * 1000,
};

type Report = { kind: string; ok: boolean; scope: string; createdAt: Date };
/**
 * `verified` needs a good and fresh report about real data. A test with invented data is `test`: it
 * shows that the way works, and nothing about the copies of the customers.
 */
export function stateOf(
  kind: ReportKind,
  report: Report | null,
  now = Date.now(),
): 'verified' | 'test' | 'failed' | 'late' | 'none' {
  if (!report) return 'none';
  if (!report.ok) return 'failed';
  const age = now - report.createdAt.getTime();
  if (age < -60_000 || age > FRESH[kind]) return 'late';
  return report.scope === 'live' ? 'verified' : 'test';
}

export async function readBackups(scope: PlatformScope) {
  await authorizePlatform(scope, 'backup.view');
  const { tx } = scope;
  const latest = await Promise.all(
    REPORT_KINDS.map(async (kind) => {
      const report = await tx.operationReport.findFirst({
        where: { kind },
        orderBy: { createdAt: 'desc' },
      });
      return { kind, report, state: stateOf(kind, report) };
    }),
  );
  const history = await tx.operationReport.findMany({
    where: { kind: { in: ['backup', 'files', 'drill'] } },
    orderBy: { createdAt: 'desc' },
    take: 30,
  });
  const [copies] = await tx.$queryRaw<
    { businesses: number; copies: number; bytes: bigint; newest: Date | null }[]
  >`
    select count(distinct "businessId")::int as businesses, count(*)::int as copies,
      coalesce(sum("bytes"), 0)::bigint as bytes, max("createdAt") as newest
    from "BusinessCopy" where "removedAt" is null and "kind" = 'daily'`;
  return { latest, history, copies: { ...copies!, bytes: Number(copies!.bytes) } };
}
export type BackupsPage = Awaited<ReturnType<typeof readBackups>>;
