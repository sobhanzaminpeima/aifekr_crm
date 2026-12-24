import { writePlatformAudit } from '@/lib/audit';
import type { AccountsScope, Actor } from '@/lib/db';
import type { MasterKeyEntry } from '@/lib/env/master-keys';
import { AppError } from '@/lib/errors';
import { open, seal } from './box';
import { createEnvelope, type WrappedKey } from './envelope';

// p1.<version of the data key>.<box>. Never the same as a value of a business, which starts with v1.
const STORED = /^p1\.([1-9]\d{0,8})\.([\w-]+)$/;
const HOLDER = ['crm.platform-data-key', 'v1'] as const;

/** `rowId`: the id of the row that keeps the value. `purpose`: its place, "Authenticator.secret". */
export type Place = { purpose: string; rowId: string };
type Scope = { tx: Pick<AccountsScope['tx'], 'platformDataKey' | 'platformAuditLog'> };

/**
 * As createSecrets(), for secrets that belong to a person or to the platform and to no business.
 * They share one data key, so every value is bound to its row: moved to the row of somebody else, it
 * does not open. Make the id first (newId()), then encrypt, then save the row with this id.
 */
export function createPersonSecrets(masterKeys: MasterKeyEntry[]) {
  const envelope = createEnvelope(masterKeys);
  const { current } = envelope;
  const SYSTEM: Actor = { type: 'system', id: 'crypto' };

  const newest = ({ tx }: Scope) => tx.platformDataKey.findFirst({ orderBy: { version: 'desc' } });

  /** A parallel call that makes the same version waits here, and then both use the one saved. */
  async function addVersion({ tx }: Scope, version: number, actor: Actor): Promise<WrappedKey> {
    const { count } = await tx.platformDataKey.createMany({
      data: [{ version, ...envelope.wrapNew(HOLDER, version) }],
      skipDuplicates: true,
    });
    if (count === 1) {
      await writePlatformAudit(
        { tx, actor },
        {
          action: 'platform_data_key.create',
          targetType: 'PlatformDataKey',
          targetId: String(version),
          after: { version, masterKeyId: current },
        },
      );
    }
    return tx.platformDataKey.findUniqueOrThrow({ where: { version } });
  }

  function contextOf({ purpose, rowId }: Place, version: number) {
    // Without an id two rows could swap their values.
    if (!purpose || !rowId) throw new AppError('crypto.no_place');
    return ['crm.platform-value', 'v1', purpose, rowId, version] as const;
  }

  return {
    async encrypt(scope: Scope, place: Place, plain: string): Promise<string> {
      const row = (await newest(scope)) ?? (await addVersion(scope, 1, SYSTEM));
      const context = contextOf(place, row.version);
      const box = envelope.withKey(HOLDER, row, (key) => seal(key, context, Buffer.from(plain)));
      return `p1.${row.version}.${box}`;
    },

    async decrypt({ tx }: Scope, place: Place, stored: string): Promise<string> {
      const [, digits, box] = STORED.exec(stored) ?? [];
      if (!digits || !box) throw new AppError('crypto.unknown_format');
      const version = Number(digits);
      const row = await tx.platformDataKey.findUnique({ where: { version } });
      if (!row) throw new AppError('crypto.cannot_decrypt');
      const context = contextOf(place, version);
      return envelope.withKey(HOLDER, row, (key) => open(key, context, box)).toString('utf8');
    },

    /** New values use a new key from now on. Old values stay readable. Returns the new version. */
    async rotateDataKey(scope: Scope, actor: Actor): Promise<number> {
      const row = await newest(scope);
      return (await addVersion(scope, (row?.version ?? 0) + 1, actor)).version;
    },

    /** Wraps the data keys with the current master key. The values stay the same. Returns how many. */
    async rewrap({ tx }: Scope, actor: Actor): Promise<number> {
      const rows = await tx.platformDataKey.findMany({ where: { masterKeyId: { not: current } } });
      let changed = 0;
      for (const row of rows) {
        const { count } = await tx.platformDataKey.updateMany({
          where: { version: row.version, masterKeyId: row.masterKeyId },
          data: envelope.wrapAgain(HOLDER, row),
        });
        if (count === 0) continue;
        changed += 1;
        await writePlatformAudit(
          { tx, actor },
          {
            action: 'platform_data_key.rewrap',
            targetType: 'PlatformDataKey',
            targetId: String(row.version),
            before: { masterKeyId: row.masterKeyId },
            after: { masterKeyId: current },
          },
        );
      }
      return changed;
    },
  };
}

export type PersonSecrets = ReturnType<typeof createPersonSecrets>;
