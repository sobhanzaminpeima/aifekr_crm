import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { inspect } from 'node:util';
import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { rewrapAll } from '@/lib/crypto/rewrap-all';
import { createSecrets, type Secrets } from '@/lib/crypto/secrets';
import type { Database, TenantScope } from '@/lib/db/database';
import { actor, connect, newBusinesses, testDatabase, urls } from '../support/database';

const newKey = (id: string) => ({ id, key: randomBytes(32).toString('base64') });
const k1 = newKey('k1');
const k2 = newKey('k2');
const FIELD = 'Test.apiKey';
const PLAIN = 'کلید محرمانه 123';

let owner: Client;
let db: Database;
let a: string;
let b: string;
const secrets = createSecrets([k1]);

beforeAll(async () => {
  owner = await connect('owner');
  db = testDatabase();
});
beforeEach(async () => {
  // Other tests leave rows that hold no real key.
  await owner.query('truncate "DataKey"');
  [a, b] = (await newBusinesses(owner, 2)) as [string, string];
});
afterAll(async () => {
  await owner?.query('truncate "DataKey"');
  await db?.close();
  await owner?.end();
});

const inside = <T>(businessId: string, fn: (scope: TenantScope) => Promise<T>) =>
  db.withTenant({ businessId, actor }, fn);
const encrypt = (businessId = a, box: Secrets = secrets, plain = PLAIN) =>
  inside(businessId, (scope) => box.encrypt(scope, FIELD, plain));
const decrypt = (stored: string, businessId = a, purpose = FIELD, box: Secrets = secrets) =>
  inside(businessId, (scope) => box.decrypt(scope, purpose, stored));
const keysOf = (businessId: string) =>
  inside(businessId, ({ tx }) => tx.dataKey.findMany({ orderBy: { version: 'asc' } }));

describe('values', () => {
  it.each(['', PLAIN, 'x'.repeat(100_000)])('come back unchanged (%#)', async (plain) => {
    const stored = await encrypt(a, secrets, plain);
    expect(stored).toMatch(/^v1\.1\.[\w-]+$/);
    expect(await decrypt(stored)).toBe(plain);
  });

  it('get a fresh nonce, so the same text never looks the same', async () => {
    const boxes = [await encrypt(), await encrypt(), await encrypt()];
    expect(new Set(boxes.map((box) => box.split('.')[2]!.slice(0, 16))).size).toBe(3);
  });

  it('do not open after any change', async () => {
    const stored = await encrypt();
    const [format, version, box] = stored.split('.') as [string, string, string];
    const bytes = Buffer.from(box, 'base64url');
    for (const place of [0, 12, 28, bytes.length - 1]) {
      const changed = Buffer.from(bytes);
      changed[place]! ^= 1;
      const text = `${format}.${version}.${changed.toString('base64url')}`;
      await expect(decrypt(text)).rejects.toThrow('crypto.cannot_decrypt');
    }
    for (const short of [bytes.subarray(0, 20), bytes.subarray(0, -1)]) {
      const text = `v1.1.${short.toString('base64url')}`;
      await expect(decrypt(text)).rejects.toThrow('crypto.cannot_decrypt');
    }
    await expect(decrypt(`v1.2.${box}`)).rejects.toThrow('crypto.cannot_decrypt');
    for (const text of ['', PLAIN, `v2.1.${box}`, `v1.0.${box}`, 'v1.1.']) {
      await expect(decrypt(text)).rejects.toThrow('crypto.unknown_format');
    }
  });

  it('do not open for another business or another purpose', async () => {
    const stored = await encrypt(a);
    await expect(decrypt(stored, b)).rejects.toThrow('crypto.cannot_decrypt');
    await encrypt(b);
    await expect(decrypt(stored, b)).rejects.toThrow('crypto.cannot_decrypt');
    await expect(decrypt(stored, a, 'Test.token')).rejects.toThrow('crypto.cannot_decrypt');
    expect(await decrypt(stored)).toBe(PLAIN);
  });
});

describe('data keys', () => {
  it('parallel first use makes one key, and every value opens', async () => {
    const boxes = await Promise.all(Array.from({ length: 5 }, () => encrypt()));
    expect(await keysOf(a)).toHaveLength(1);
    for (const box of boxes) expect(await decrypt(box)).toBe(PLAIN);
  });

  it('a wrapped key of one business is useless in the row of another', async () => {
    const stored = await encrypt(a);
    await encrypt(b);
    const [row] = await keysOf(a);
    await inside(b, ({ tx }) =>
      tx.dataKey.updateMany({ data: { wrappedKey: row!.wrappedKey, updatedAt: new Date() } }),
    );
    await expect(decrypt(stored, b)).rejects.toThrow('crypto.cannot_decrypt');
  });

  it('rotation: new values use the new key, old values stay readable, and it is audited', async () => {
    const old = await encrypt();
    // Two at once make one new version.
    const rotate = () => inside(a, (scope) => secrets.rotateDataKey(scope));
    expect(await Promise.all([rotate(), rotate()])).toEqual([2, 2]);
    const fresh = await encrypt();
    expect([old, fresh].map((box) => box.split('.')[1])).toEqual(['1', '2']);
    expect([await decrypt(old), await decrypt(fresh)]).toEqual([PLAIN, PLAIN]);
    expect((await keysOf(a)).map((key) => key.version)).toEqual([1, 2]);
    const audit = await inside(a, ({ tx }) =>
      tx.auditLog.findMany({ where: { action: 'data_key.create' }, orderBy: { id: 'asc' } }),
    );
    expect(audit.map((entry) => entry.targetId)).toEqual(['1', '2']);
  });

  it('crm_app cannot delete a key or change its version', async () => {
    await encrypt();
    await expect(inside(a, ({ tx }) => tx.dataKey.deleteMany())).rejects.toThrow(/denied/);
    const change = inside(a, ({ tx }) => tx.dataKey.updateMany({ data: { version: 9 } }));
    await expect(change).rejects.toThrow(/denied/);
  });
});

describe('master key', () => {
  const rotated = createSecrets([k2, k1]);
  const onlyNew = createSecrets([k2]);

  it('rotation: old secrets stay readable, new ones use the new key, then the old key can go', async () => {
    const old = await encrypt(a);
    // The new key is current, but nothing is wrapped again yet.
    expect(await decrypt(old, a, FIELD, rotated)).toBe(PLAIN);
    await encrypt(b, rotated);
    expect((await keysOf(b))[0]!.masterKeyId).toBe('k2');
    await expect(decrypt(old, a, FIELD, onlyNew)).rejects.toThrow('crypto.master_key_missing');

    expect(await rewrapAll(db, rotated, 'k2')).toEqual({ businesses: 1, keys: 1, failed: [] });
    expect(await decrypt(old, a, FIELD, onlyNew)).toBe(PLAIN);
    await expect(decrypt(old, a, FIELD, secrets)).rejects.toThrow('crypto.master_key_missing');
    expect(await rewrapAll(db, rotated, 'k2')).toEqual({ businesses: 0, keys: 0, failed: [] });
  });

  it('continues after a stop halfway, also with several versions of a data key', async () => {
    const stored = new Map<string, string[]>();
    for (const id of [a, b]) {
      const first = await encrypt(id);
      await inside(id, (scope) => secrets.rotateDataKey(scope));
      stored.set(id, [first, await encrypt(id)]);
    }
    let calls = 0;
    const breaking = {
      rewrap: async (scope: TenantScope) => {
        const count = await rotated.rewrap(scope);
        // The second business is changed, but its transaction does not end.
        if (++calls === 2) throw new Error('power is gone');
        return count;
      },
    };
    await expect(rewrapAll(db, breaking, 'k2')).rejects.toThrow('power is gone');
    const state = async () =>
      (await Promise.all([a, b].map(keysOf))).flat().map((key) => key.masterKeyId);
    expect((await state()).toSorted()).toEqual(['k1', 'k1', 'k2', 'k2']);

    expect(await rewrapAll(db, rotated, 'k2')).toEqual({ businesses: 1, keys: 2, failed: [] });
    expect(await state()).toEqual(['k2', 'k2', 'k2', 'k2']);
    for (const [id, boxes] of stored) {
      for (const box of boxes) expect(await decrypt(box, id, FIELD, onlyNew)).toBe(PLAIN);
    }
  });

  it('names a business whose old key is missing, and goes on with the others', async () => {
    await encrypt(a, createSecrets([newKey('lost')]));
    await encrypt(b);
    expect(await rewrapAll(db, rotated, 'k2')).toEqual({
      businesses: 1,
      keys: 1,
      failed: [{ businessId: a, code: 'crypto.master_key_missing' }],
    });
  });

  it('the command line tool does the same, twice, and shows no key', async () => {
    // Other tests leave a key of persons that these master keys do not open.
    await owner.query('truncate "PlatformDataKey"');
    const stored = await encrypt(a);
    const run = () =>
      spawnSync(process.execPath, ['--import', 'tsx', 'tools/rotate-master-key.ts'], {
        encoding: 'utf8',
        env: {
          ...process.env,
          CRM_DATABASE_URL: urls.app,
          CRM_MASTER_KEY: `k2:${k2.key}`,
          CRM_MASTER_KEYS_READONLY: `k1:${k1.key}`,
        },
      });
    const [first, second] = [run(), run()];
    expect([first.status, second.status]).toEqual([0, 0]);
    expect(first.stdout).toContain('Wrapped 1 data keys of 1 businesses with "k2"');
    expect(second.stdout).toContain('Wrapped 0 data keys');
    for (const { key } of [k1, k2]) {
      expect(first.stdout + first.stderr + second.stdout + second.stderr).not.toContain(key);
    }
    expect(await decrypt(stored, a, FIELD, onlyNew)).toBe(PLAIN);
  });

  it('errors hold no key, no text and no box, also inside', async () => {
    const stored = await encrypt();
    const box = stored.split('.')[2]!;
    const [row] = await keysOf(a);
    const errors = await Promise.all(
      [
        decrypt(stored, a, 'Test.other'),
        decrypt(stored, a, FIELD, onlyNew),
        decrypt(`v9.${box}`),
        decrypt(stored, a, FIELD, createSecrets([{ ...k2, id: 'k1' }])),
      ].map((failing) => failing.then(String, (error: unknown) => inspect(error, { depth: 9 }))),
    );
    for (const text of errors) {
      expect(text).toContain('AppError: crypto.');
      for (const hidden of [PLAIN, box, k1.key, k2.key, row!.wrappedKey]) {
        expect(text).not.toContain(hidden);
      }
    }
    expect(inspect(secrets, { depth: 9, showHidden: true })).not.toContain(k1.key);
  });
});
