import { createHash } from 'node:crypto';
import type { TenantScope } from '@/lib/db';

/** The rule of the database for the name of a flag. */
export const FLAG_NAME = /^[a-z][a-z_.]{1,59}$/;

/**
 * The place of a business from 0 to 99, always the same one for this flag. When the share grows from
 * 10 to 20 percent, the first ten stay in. Another flag has other places, so that not always the same
 * customers are the first.
 */
export function placeOf(flag: string, businessId: string): number {
  const hash = createHash('sha256').update(`${flag}:${businessId.toLowerCase()}`).digest();
  return hash.readUInt32BE(0) % 100;
}

/** `choice`: what was chosen for this one business. It wins over the share. */
export const flagCounts = (
  flag: { name: string; percent: number },
  businessId: string,
  choice: boolean | null | undefined,
): boolean => choice ?? placeOf(flag.name, businessId) < flag.percent;

/** All flags that are on for this business. A flag that nobody has set is off. */
export async function flagsOn({ tx, businessId }: TenantScope): Promise<ReadonlySet<string>> {
  const flags = await tx.featureFlag.findMany({ select: { name: true, percent: true } });
  const choices = await tx.featureFlagChoice.findMany({ select: { flag: true, isOn: true } });
  const chosen = new Map(choices.map(({ flag, isOn }) => [flag, isOn]));
  return new Set(
    flags
      .filter((flag) => flagCounts(flag, businessId, chosen.get(flag.name)))
      .map(({ name }) => name),
  );
}

/** A right or a limit never hangs on a flag alone: it only says whether something new is shown. */
export const flagIsOn = async (scope: TenantScope, name: string): Promise<boolean> =>
  (await flagsOn(scope)).has(name);
