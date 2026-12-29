import { z } from 'zod';
import type { PlatformScope } from '@/lib/db';
import { HEALTH_REASONS } from '@/lib/pilot/journeys';
import { authorizePlatform } from '../authorize';

/** The parts of a health signal that the platform reads. */
export const healthSchema = z.object({
  colour: z.enum(['green', 'yellow', 'red']),
  reasons: z.array(z.enum(HEALTH_REASONS)),
  activeDays: z.number(),
  answered: z.number(),
  waiting: z.number(),
  approvals: z.number(),
});
export type HealthData = z.infer<typeof healthSchema>;
const SHOWN = 200;

/** The newest signal of every active business, the ones that need care first. Only numbers. */
export async function readRetention(scope: PlatformScope) {
  await authorizePlatform(scope, 'retention.view');
  const rows = await scope.tx.$queryRaw<
    { id: string; name: string; day: Date | null; data: unknown }[]
  >`
    select b."id"::text, b."name", s."day", s."data"
    from "Business" b left join lateral (
      select "day", "data" from "BusinessSignal"
      where "businessId" = b."id" and "kind" = 'health' order by "day" desc limit 1) s on true
    where b."status" = 'active'
    order by case s."data"->>'colour' when 'red' then 0 when 'yellow' then 1 when 'green' then 3
      else 2 end, b."id"
    limit ${SHOWN}`;
  const businesses = rows.map(({ id, name, day, data }) => ({
    id,
    name,
    day,
    health: healthSchema.safeParse(data).data ?? null,
  }));
  const count = (colour: string) => businesses.filter((b) => b.health?.colour === colour).length;
  return {
    businesses,
    totals: { green: count('green'), yellow: count('yellow'), red: count('red') },
  };
}
export type RetentionPage = Awaited<ReturnType<typeof readRetention>>;
