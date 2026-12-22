import { createSecretKey, randomBytes, type KeyObject } from 'node:crypto';
import { writeAudit } from '@/lib/audit';
import type { TenantScope } from '@/lib/db';
import type { MasterKeyEntry } from '@/lib/env/master-keys';
import { AppError } from '@/lib/errors';
import { open, seal } from './box';

const KEY_BYTES = 32;
// v1.<version of the data key>.<box>. A later format gets another first part.
const STORED = /^v1\.([1-9]\d{0,8})\.([\w-]+)$/;

type DataKeyRow = { version: number; wrappedKey: string; masterKeyId: string };

/**
 * Envelope encryption. Each business has its own random data key. The database keeps it only
 * wrapped with a master key, which only the environment knows. Data keys are opened for one call
 * and never kept in memory.
 *
 * `purpose` names the place of the value, for example "ShopConnection.apiKey". A value opens only
 * for the same business and purpose. If two rows must not swap values, put the row id in it.
 */
export function createSecrets(masterKeys: MasterKeyEntry[]) {
  const masters = new Map<string, KeyObject>(
    masterKeys.map(({ id, key }) => [id, createSecretKey(Buffer.from(key, 'base64'))]),
  );
  const current = masterKeys[0]!.id;

  const wrapContext = (businessId: string, version: number) =>
    ['crm.data-key', 'v1', businessId, version] as const;

  function wrap(businessId: string, version: number, dataKey: Buffer) {
    const box = seal(masters.get(current)!, wrapContext(businessId, version), dataKey);
    return { wrappedKey: `v1.${box}`, masterKeyId: current };
  }

  function unwrap(businessId: string, row: DataKeyRow): Buffer {
    const master = masters.get(row.masterKeyId);
    if (!master) throw new AppError('crypto.master_key_missing');
    if (!row.wrappedKey.startsWith('v1.')) throw new AppError('crypto.unknown_format');
    return open(master, wrapContext(businessId, row.version), row.wrappedKey.slice(3));
  }

  function withDataKey<T>(businessId: string, row: DataKeyRow, fn: (key: KeyObject) => T): T {
    const bytes = unwrap(businessId, row);
    try {
      return fn(createSecretKey(bytes));
    } finally {
      bytes.fill(0);
    }
  }

  const newest = ({ tx }: TenantScope) => tx.dataKey.findFirst({ orderBy: { version: 'desc' } });

  /** A parallel call that makes the same version waits here, and then both use the one saved. */
  async function addVersion(scope: TenantScope, version: number): Promise<DataKeyRow> {
    const { tx, businessId } = scope;
    const bytes = randomBytes(KEY_BYTES);
    const { count } = await tx.dataKey.createMany({
      data: [{ businessId, version, ...wrap(businessId, version, bytes) }],
      skipDuplicates: true,
    });
    bytes.fill(0);
    if (count === 1) {
      await writeAudit(scope, {
        action: 'data_key.create',
        targetType: 'DataKey',
        targetId: String(version),
        after: { version, masterKeyId: current },
      });
    }
    return tx.dataKey.findUniqueOrThrow({
      where: { businessId_version: { businessId, version } },
    });
  }

  const valueContext = (businessId: string, purpose: string, version: number) =>
    ['crm.value', 'v1', businessId, purpose, version] as const;

  return {
    async encrypt(scope: TenantScope, purpose: string, plain: string): Promise<string> {
      const { businessId } = scope;
      const row = (await newest(scope)) ?? (await addVersion(scope, 1));
      const context = valueContext(businessId, purpose, row.version);
      const box = withDataKey(businessId, row, (key) => seal(key, context, Buffer.from(plain)));
      return `v1.${row.version}.${box}`;
    },

    async decrypt({ tx, businessId }: TenantScope, purpose: string, stored: string) {
      const [, digits, box] = STORED.exec(stored) ?? [];
      if (!digits || !box) throw new AppError('crypto.unknown_format');
      const version = Number(digits);
      const row = await tx.dataKey.findUnique({
        where: { businessId_version: { businessId, version } },
      });
      if (!row) throw new AppError('crypto.cannot_decrypt');
      const context = valueContext(businessId, purpose, version);
      return withDataKey(businessId, row, (key) => open(key, context, box)).toString('utf8');
    },

    /** New values use a new key from now on. Old values stay readable. Returns the new version. */
    async rotateDataKey(scope: TenantScope): Promise<number> {
      const row = await newest(scope);
      return (await addVersion(scope, (row?.version ?? 0) + 1)).version;
    },

    /**
     * Wraps the data keys of this business with the current master key. The data keys and the
     * values stay the same. Returns how many it changed: 0 when there is nothing left to do.
     */
    async rewrap(scope: TenantScope): Promise<number> {
      const { tx, businessId } = scope;
      const rows = await tx.dataKey.findMany({ where: { masterKeyId: { not: current } } });
      let changed = 0;
      for (const row of rows) {
        const bytes = unwrap(businessId, row);
        const { count } = await tx.dataKey.updateMany({
          where: { id: row.id, masterKeyId: row.masterKeyId },
          data: wrap(businessId, row.version, bytes),
        });
        bytes.fill(0);
        if (count === 0) continue;
        changed += 1;
        await writeAudit(scope, {
          action: 'data_key.rewrap',
          targetType: 'DataKey',
          targetId: String(row.version),
          before: { masterKeyId: row.masterKeyId },
          after: { masterKeyId: current },
        });
      }
      return changed;
    },
  };
}

export type Secrets = ReturnType<typeof createSecrets>;
