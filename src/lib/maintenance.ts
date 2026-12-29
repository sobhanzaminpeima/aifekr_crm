import { z } from 'zod';
import type { Database, TenantScope } from '@/lib/db';

/** While we work on the platform nobody changes anything in /app, /partner and the API. */
export const MAINTENANCE = 'maintenance';
const saved = z.object({ isOn: z.boolean(), until: z.iso.datetime().nullable() });
export type Maintenance = { isOn: boolean; until: Date | null };

export function maintenanceOf(value: unknown): Maintenance {
  const { data } = saved.safeParse(value);
  return { isOn: data?.isOn ?? false, until: data?.until ? new Date(data.until) : null };
}

export async function readMaintenance({ tx }: Pick<TenantScope, 'tx'>): Promise<Maintenance> {
  const row = await tx.platformSetting.findUnique({ where: { name: MAINTENANCE } });
  return maintenanceOf(row?.value);
}

/** The same for places without a business. */
export async function maintenanceNow(db: Pick<Database, 'withAccounts'>): Promise<Maintenance> {
  const rows = await db.withAccounts(
    ({ tx }) =>
      tx.$queryRaw<{ value: unknown }[]>`
        select value from "PlatformSetting" where name = ${MAINTENANCE}`,
  );
  return maintenanceOf(rows[0]?.value);
}
