import { z } from 'zod';
import { parseNetworks } from '../http/networks';
import { hasRepeatedKey, masterKey, masterKeyList } from './master-keys';

// Messages here are shown at startup. They must never contain the value.
export const required = z.string({ error: 'is missing' });

const url = (protocols: string[]) =>
  required.refine((value) => protocols.includes(URL.parse(value)?.protocol ?? ''), {
    error: `must be a full address that starts with ${protocols.map((p) => `${p}//`).join(' or ')}`,
  });

const isLocal = (host = '') => ['127.0.0.1', 'localhost', '[::1]'].includes(host);

/**
 * A name without a dot, or one that ends in .internal, is a neighbour in the private network of the
 * containers. Everything else is another computer, and the way to it must be encrypted.
 */
const isNear = (host = '') => isLocal(host) || !host.includes('.') || host.endsWith('.internal');
const secured = (is: (url: URL) => boolean) => (value: string) => {
  const parsed = URL.parse(value);
  return !parsed || isNear(parsed.hostname) || is(parsed);
};

export const postgresUrl = url(['postgresql:', 'postgres:'])
  .refine((value) => (URL.parse(value)?.pathname.length ?? 0) > 1, {
    error: 'must contain the database name',
  })
  .refine(
    secured(({ searchParams }) => searchParams.get('sslmode') === 'verify-full'),
    { error: 'must end with ?sslmode=verify-full, because the database is on another computer' },
  );

/** The address of an S3-compatible storage. */
export const storageUrl = url(['http:', 'https:']).refine(
  secured(({ protocol }) => protocol === 'https:'),
  { error: 'must start with https://, because the storage is on another computer' },
);

/** The stream of all changes. Its role may read no table. */
export const databaseReplicaUrl = postgresUrl.refine(
  (value) => URL.parse(value)?.username === 'crm_backup',
  { error: 'must use the role crm_backup' },
);

/** Every variable is explained in .env.example. A test keeps the two lists equal. */
export const envSchema = z
  .object({
    // The public address. Origin checks, HSTS and later all links use it, never the Host header.
    CRM_APP_URL: url(['http:', 'https:'])
      .refine((value) => URL.parse(value)?.origin === value, {
        error: 'must be only the address, without a path or a slash at the end',
      })
      .refine((value) => value.startsWith('https:') || isLocal(URL.parse(value)?.hostname), {
        error: 'must start with https://, except on this computer',
      }),

    CRM_DATABASE_URL: postgresUrl,
    CRM_REDIS_URL: url(['redis:', 'rediss:']).refine(
      secured(({ protocol }) => protocol === 'rediss:'),
      { error: 'must start with rediss://, because Redis is on another computer' },
    ),
    CRM_S3_ENDPOINT: storageUrl,
    CRM_S3_REGION: required,
    CRM_S3_ACCESS_KEY: required,
    CRM_S3_SECRET_KEY: required.min(8, { error: 'must have at least 8 characters' }),

    CRM_MASTER_KEY: masterKey,
    CRM_MASTER_KEYS_READONLY: masterKeyList.optional(),

    CRM_LOG_LEVEL: z
      .enum(['debug', 'info', 'warn', 'error'], { error: 'must be debug, info, warn or error' })
      .optional(),

    // How sign-in codes are sent. Real providers come later. See src/lib/env/development-sms.ts.
    CRM_SMS: z.enum(['log'], { error: 'must be log or empty' }).optional(),

    // How many of our own proxies stand in front of the application. Default: 1.
    CRM_PROXY_HOPS: z
      .string()
      .regex(/^[1-5]$/, { error: 'must be a number from 1 to 5' })
      .transform(Number)
      .optional(),

    // The super admin. Without `on` there is no /admin on this server. It then needs its own database
    // role and the addresses from which our people come. See src/lib/platform/door.ts.
    CRM_ADMIN: z.enum(['on'], { error: 'must be on or empty' }).optional(),
    CRM_ADMIN_DATABASE_URL: postgresUrl.optional(),
    CRM_ADMIN_ADDRESSES: z
      .string()
      .refine((value) => value === 'any' || parseNetworks(value) !== null, {
        error: 'must be any, or addresses and networks with a comma between them',
      })
      .optional(),

    // The panel of the resellers, with the role crm_partner. Without it there is no /partner here.
    CRM_PARTNER_DATABASE_URL: postgresUrl
      .refine((value) => URL.parse(value)?.username === 'crm_partner', {
        error: 'must use the role crm_partner',
      })
      .optional(),

    // The modules of the CRM for the businesses of the pilot, see src/lib/developer.ts.
    CRM_PILOT: z.enum(['on'], { error: 'must be on or empty' }).optional(),

    // How customers of a business can pay online: every business with its own merchant id of Zarinpal,
    // and never with one of ours. `sandbox` moves no money. See src/lib/payment/zarinpal.ts.
    CRM_ZARINPAL: z
      .enum(['off', 'sandbox', 'live'], { error: 'must be off, sandbox or live' })
      .optional(),
    // Our own merchant id, for what businesses pay us. Without it they pay by transfer. Only for that:
    // buyers of a business never pay with it. The mode is that of CRM_ZARINPAL.
    CRM_PLATFORM_ZARINPAL_ID: z.guid({ error: 'must be the 36 signs of a merchant id' }).optional(),
    // Where businesses transfer money to us, as it is shown to them. Without it: only online.
    CRM_PLATFORM_ACCOUNT: z.string().trim().min(5).max(300).optional(),
    // The tax system of Iran. Only a double exists: no real one before the owner has said yes.
    CRM_TAX_SYSTEM: z.enum(['off', 'fake'], { error: 'must be off or fake' }).optional(),

    // The second way for alerts of the platform: an address outside this server, and the secret that
    // signs each message. See src/lib/platform/operations/watch.ts.
    CRM_ALERT_URL: url(['http:', 'https:'])
      .refine((value) => value.startsWith('https:') || isLocal(URL.parse(value)?.hostname), {
        error: 'must start with https://, except on this computer',
      })
      .optional(),
    CRM_ALERT_SECRET: z.string().min(32, { error: 'must have at least 32 characters' }).optional(),

    // The page with all components for developers, see src/lib/developer.ts.
    CRM_SHOWCASE: z.enum(['on'], { error: 'must be on or empty' }).optional(),

    // Only compose.yaml reads these. A server that does not use it leaves them out.
    CRM_LOCAL_POSTGRES_PASSWORD: z.string().optional(),
    CRM_LOCAL_REDIS_PASSWORD: z.string().optional(),
  })
  .refine((env) => !hasRepeatedKey(env), {
    path: ['CRM_MASTER_KEYS_READONLY'],
    error: 'repeats the name or the key of another master key',
  })
  .refine((env) => !env.CRM_ADMIN || env.CRM_ADMIN_DATABASE_URL, {
    path: ['CRM_ADMIN_DATABASE_URL'],
    error: 'is missing, but CRM_ADMIN is on',
  })
  .refine((env) => !env.CRM_ADMIN || env.CRM_ADMIN_ADDRESSES, {
    path: ['CRM_ADMIN_ADDRESSES'],
    error: 'is missing, but CRM_ADMIN is on',
  })
  .refine((env) => !env.CRM_ALERT_URL || env.CRM_ALERT_SECRET, {
    path: ['CRM_ALERT_SECRET'],
    error: 'is missing, but CRM_ALERT_URL is there',
  });

export type Env = z.infer<typeof envSchema>;
