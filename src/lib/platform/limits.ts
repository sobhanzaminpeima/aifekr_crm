import type { PlatformScope } from '@/lib/db';
import type { Limit } from '@/lib/accounts/limits';

/**
 * Counts one more under each key and stops at the first that is used up. Returns the seconds to wait,
 * or 0. The key is a keyed hash, so the table holds no name and no address. The counters are in a table
 * of /admin alone: a flood at the sign-in of /app locks nobody out here.
 */
export async function countPlatform(
  { tx }: Pick<PlatformScope, 'tx'>,
  counts: readonly (Limit & { key: string })[],
): Promise<number> {
  for (const { key, max, seconds } of counts) {
    const [row] = await tx.$queryRaw<{ count: number; left: number }[]>`
      insert into "PlatformRateCount" as r ("key", "count", "expiresAt")
      values (${key}, 1, clock_timestamp() + make_interval(secs => ${seconds}::int))
      on conflict ("key") do update set
        "count" = case when r."expiresAt" <= clock_timestamp() then 1 else r."count" + 1 end,
        "expiresAt" = case when r."expiresAt" <= clock_timestamp()
          then excluded."expiresAt" else r."expiresAt" end
      returning "count", ceil(extract(epoch from "expiresAt" - clock_timestamp()))::int as left`;
    if (row!.count > max) return Math.max(1, row!.left);
  }
  return 0;
}
