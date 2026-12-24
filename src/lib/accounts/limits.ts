import type { AccountsScope } from '@/lib/db';

export type Limit = { max: number; seconds: number };

const HALF_HOUR = 30 * 60;

/**
 * How many codes may be sent. Each code allows a few attempts, so these also limit the guessing.
 *
 * A stranger who asks for the number of somebody else must not lock that person out. So one address
 * gets fewer codes for a number (`pair`) than the number has in all (`number`). A browser that has
 * signed in with this number before has its own count (`device`), which no stranger can use up. And
 * no window is longer than half an hour.
 *
 * With IPv6 one customer has a great many addresses. So `address` counts a /56 there, which is one
 * home, and `network` a /48, the most that one customer gets. `pair` counts a /48 too.
 */
export const LIMITS = {
  /** Between two codes for the same number from the same place. The page counts this down. */
  gap: { max: 1, seconds: 60 },
  pair: { max: 4, seconds: HALF_HOUR },
  number: { max: 6, seconds: HALF_HOUR },
  device: { max: 5, seconds: HALF_HOUR },
  /** High, because the customers of a mobile operator share few addresses. */
  address: { max: 100, seconds: HALF_HOUR },
  /**
   * Three times as many as an address: one or two homes cannot stop their neighbours, and one
   * customer reaches less than a third of `overall`. Only for IPv6.
   */
  network: { max: 300, seconds: HALF_HOUR },
  /** Against a flood from many addresses. Known browsers have a second one of the same size. */
  overall: { max: 1000, seconds: 60 },
} as const satisfies Record<string, Limit>;

export type Limits = Record<keyof typeof LIMITS, Limit>;
export type Count = { name: keyof typeof LIMITS; key: string };

/**
 * Counts one more for each, in this order, and stops at the first that is used up. So a request that
 * one limit refuses does not use up the limits after it. Returns the seconds to wait, or 0, and
 * `reached`: the limits whose last permitted attempt is this one. Each is there once in its time.
 * Always the same order, so two requests never wait for each other.
 */
export async function countAll(
  tx: AccountsScope['tx'],
  counts: readonly Count[],
  limits: Limits = LIMITS,
): Promise<{
  waitSeconds: number;
  refusedBy?: keyof typeof LIMITS;
  reached: (keyof typeof LIMITS)[];
}> {
  const reached: (keyof typeof LIMITS)[] = [];
  for (const { name, key } of counts) {
    const limit = limits[name];
    const [row] = await tx.$queryRaw<{ count: number; left: number }[]>`
      insert into "RateCount" as r ("key", "count", "expiresAt")
      values (${key}, 1, clock_timestamp() + make_interval(secs => ${limit.seconds}::int))
      on conflict ("key") do update set
        "count" = case when r."expiresAt" <= clock_timestamp() then 1 else r."count" + 1 end,
        "expiresAt" = case when r."expiresAt" <= clock_timestamp()
          then excluded."expiresAt" else r."expiresAt" end
      returning "count", ceil(extract(epoch from "expiresAt" - clock_timestamp()))::int as left`;
    if (row!.count > limit.max) {
      return { waitSeconds: Math.max(1, row!.left), refusedBy: name, reached };
    }
    if (row!.count === limit.max) reached.push(name);
  }
  return { waitSeconds: 0, reached };
}
