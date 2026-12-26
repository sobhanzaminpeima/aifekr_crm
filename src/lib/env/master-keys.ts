import { z } from 'zod';

/** The key in .env.example. It is public, so it protects nothing. */
export const EXAMPLE_MASTER_KEY = 'ZXhhbXBsZS1vbmx5LWZvci1sb2NhbC1kZXZlbG9wISE=';

export type MasterKeyEntry = { id: string; key: string };

const KEY_BYTES = 32;

const parts = (value: string): MasterKeyEntry[] =>
  value.split(',').map((entry) => {
    const [id = '', ...key] = entry.trim().split(':');
    return { id, key: key.join(':') };
  });

const isKey = ({ id, key }: MasterKeyEntry) => {
  const bytes = Buffer.from(key, 'base64');
  // The second test refuses text that is not clean base64, which Buffer would accept in part.
  return (
    /^[a-z0-9][a-z0-9-]{0,31}$/.test(id) &&
    bytes.length === KEY_BYTES &&
    bytes.toString('base64') === key
  );
};

const FORMAT = 'name:key, where key is 32 random bytes in base64';
export const masterKey = z
  .string({ error: 'is missing' })
  .refine((value) => parts(value).length === 1 && parts(value).every(isKey), {
    error: `must look like ${FORMAT}`,
  });
export const masterKeyList = z.string().refine((value) => parts(value).every(isKey), {
  error: `must be a list with commas, each ${FORMAT}`,
});

export type MasterKeyEnv = {
  CRM_MASTER_KEY: string;
  CRM_MASTER_KEYS_READONLY?: string | undefined;
};

/** The first one is the current key. The others only open what they once closed. */
export const masterKeysOf = (env: MasterKeyEnv): MasterKeyEntry[] =>
  [env.CRM_MASTER_KEY, env.CRM_MASTER_KEYS_READONLY ?? ''].filter(Boolean).flatMap(parts);

export const hasRepeatedKey = (env: MasterKeyEnv) => {
  const all = masterKeysOf(env);
  return [all.map((entry) => entry.id), all.map((entry) => entry.key)].some(
    (list) => new Set(list).size < list.length,
  );
};

/**
 * With NODE_ENV=production the example key is refused. The one exception is `npm start` and
 * `npm run start:worker`, which run the production build on a developer's computer and say so
 * themselves (tools/local.mjs). It is not in .env.example, so a copied file does not bring it to
 * a server.
 */
export const exampleKeyIsAllowed = (source: Record<string, string | undefined>) =>
  source.NODE_ENV !== 'production' || source.CRM_ALLOW_EXAMPLE_KEY === 'yes';

export const isExampleKey = (value: string) =>
  parts(value).some((entry) => entry.key === EXAMPLE_MASTER_KEY);
