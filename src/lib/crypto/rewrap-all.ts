import type { Actor, Database } from '@/lib/db';
import { AppError } from '@/lib/errors';
import type { PersonSecrets } from './person-secrets';
import type { Secrets } from './secrets';

const actor: Actor = { type: 'system', id: 'rotate-master-key' };

export type RewrapResult = {
  businesses: number;
  keys: number;
  failed: { businessId: string; code: string }[];
};

/** The same for the data keys that belong to no business, in one transaction. Returns how many. */
export const rewrapPersonSecrets = (
  db: Pick<Database, 'withAccounts'>,
  secrets: Pick<PersonSecrets, 'rewrap'>,
): Promise<number> => db.withAccounts((scope) => secrets.rewrap(scope, actor));

/**
 * After a change of the master key: goes through the businesses that still have a data key of
 * another master key, one transaction each. A finished business is not found again, so it can stop
 * at any point and run again. A business that fails does not stop the others.
 */
export async function rewrapAll(
  db: Pick<Database, 'withTenant' | 'businessesToRewrap'>,
  secrets: Pick<Secrets, 'rewrap'>,
  currentMasterKeyId: string,
): Promise<RewrapResult> {
  const result: RewrapResult = { businesses: 0, keys: 0, failed: [] };
  let after: string | undefined;
  for (;;) {
    const ids = await db.businessesToRewrap(currentMasterKeyId, after);
    if (ids.length === 0) return result;
    for (const businessId of ids) {
      try {
        result.keys += await db.withTenant({ businessId, actor }, (scope) => secrets.rewrap(scope));
        result.businesses += 1;
      } catch (error) {
        // Wrong keys belong to one business. A lost database would fail for all: stop.
        if (!(error instanceof AppError)) throw error;
        result.failed.push({ businessId, code: error.code });
      }
    }
    after = ids.at(-1);
  }
}
