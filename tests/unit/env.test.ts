import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseEnv as parseDotenv } from 'node:util';
import { describe, expect, it } from 'vitest';
import { parseEnv, parseSetupEnv } from '@/lib/env';
import { copiesEnvSchema } from '@/lib/env/copies';
import { envSchema } from '@/lib/env/schema';
import { EXAMPLE_MASTER_KEY, masterKeysOf } from '@/lib/env/master-keys';
import { setupEnvSchema } from '@/lib/env/setup';

const example = readFileSync('.env.example', 'utf8');
const SECRET = 'do-not-show-me';
const KEY = randomBytes(32).toString('base64');
const OLD_KEY = randomBytes(32).toString('base64');
const valid = {
  CRM_APP_URL: 'https://crm.example.com',
  CRM_DATABASE_URL: `postgresql://crm:${SECRET}@db.example.com:5432/crm?sslmode=verify-full`,
  CRM_REDIS_URL: `rediss://:${SECRET}@redis.example.com:6379`,
  CRM_S3_ENDPOINT: 'https://files.example.com',
  CRM_S3_REGION: 'us-east-1',
  CRM_S3_ACCESS_KEY: 'crm-files',
  CRM_S3_SECRET_KEY: `${SECRET}-storage`,
  CRM_MASTER_KEY: `k2:${KEY}`,
};

function errorOf(source: Record<string, string | undefined>) {
  try {
    parseEnv(source);
  } catch (error) {
    return String(error);
  }
  throw new Error('parseEnv accepted a wrong environment');
}

describe('.env.example', () => {
  it('lists the same variables as the schemas', () => {
    const names = [...example.matchAll(/^(\w+)=/gm)].map((match) => match[1]);
    const known = { ...envSchema.shape, ...setupEnvSchema.shape, ...copiesEnvSchema.shape };
    expect(names.toSorted()).toEqual(Object.keys(known).toSorted());
  });

  it('explains every variable in a comment right above it', () => {
    const lines = example.split(/\r?\n/);
    const bare = lines.filter((line, i) => /^\w+=/.test(line) && !lines[i - 1]?.startsWith('# '));
    expect(bare).toEqual([]);
  });

  it('is a valid environment', () => {
    expect(() => parseEnv(parseDotenv(example))).not.toThrow();
    expect(() => parseSetupEnv(parseDotenv(example))).not.toThrow();
  });

  it('gives the application its own database role and none of the setup addresses', () => {
    const env = parseEnv(parseDotenv(example));
    expect(new URL(env.CRM_DATABASE_URL).username).toBe('crm_app');
    for (const name of Object.keys(setupEnvSchema.shape)) expect(env).not.toHaveProperty(name);
  });
});

describe('parseEnv', () => {
  it('opens /admin only with its own database role and a list of addresses', () => {
    const url = `postgresql://crm_platform:${SECRET}@db.example.com:5432/crm?sslmode=verify-full`;
    const on = {
      ...valid,
      CRM_ADMIN: 'on',
      CRM_ADMIN_DATABASE_URL: url,
      CRM_ADMIN_ADDRESSES: 'any',
    };
    expect(parseEnv(on)).toEqual(on);
    expect(() => parseEnv({ ...on, CRM_ADMIN_ADDRESSES: '203.0.113.0/24' })).not.toThrow();
    for (const name of ['CRM_ADMIN_DATABASE_URL', 'CRM_ADMIN_ADDRESSES']) {
      expect(errorOf({ ...on, [name]: '' })).toContain(`${name} is missing`);
    }
    for (const list of ['0.0.0.0/0', '203.0.113.9,oops', 'Any', '*']) {
      expect(errorOf({ ...on, CRM_ADMIN_ADDRESSES: list })).toContain('CRM_ADMIN_ADDRESSES');
    }
    expect(errorOf({ ...on, CRM_ADMIN: 'yes' })).toContain('CRM_ADMIN must be on or empty');
  });

  it('sends nothing in the clear to another computer', () => {
    const open = {
      CRM_DATABASE_URL: `postgresql://crm:${SECRET}@10.0.0.7:5432/crm?sslmode=require`,
      CRM_REDIS_URL: `redis://:${SECRET}@redis.example.com:6379`,
      CRM_S3_ENDPOINT: 'http://files.example.com',
    };
    for (const [name, value] of Object.entries(open)) {
      expect(errorOf({ ...valid, [name]: value })).toContain('is on another computer');
    }
    // Neighbours in the private network of the containers have names without a dot.
    const near = {
      CRM_DATABASE_URL: `postgresql://crm:${SECRET}@postgres:5432/crm`,
      CRM_REDIS_URL: `redis://:${SECRET}@redis:6379`,
      CRM_S3_ENDPOINT: 'http://storage:7070',
    };
    expect(() => parseEnv({ ...valid, ...near })).not.toThrow();
  });

  it('returns the checked values and ignores other variables', () => {
    expect(parseEnv({ ...valid, PATH: '/bin' })).toEqual(valid);
  });

  it.each(Object.keys(valid))('names %s when it is missing or empty', (name) => {
    expect(errorOf({ ...valid, [name]: undefined })).toContain(`${name} is missing`);
    expect(errorOf({ ...valid, [name]: '  ' })).toContain(`${name} is missing`);
  });

  it('names every wrong variable at once', () => {
    const message = errorOf({});
    for (const name of Object.keys(valid)) expect(message).toContain(name);
  });

  it.each([
    ['CRM_DATABASE_URL', `mysql://crm:${SECRET}@db.example.com/crm`, 'must be a full address'],
    ['CRM_DATABASE_URL', SECRET, 'must be a full address'],
    ['CRM_DATABASE_URL', `postgresql://crm:${SECRET}@db.example.com`, 'the database name'],
    ['CRM_REDIS_URL', `http://:${SECRET}@redis.example.com`, 'must be a full address'],
    ['CRM_S3_ENDPOINT', `files.example.com/${SECRET}`, 'must be a full address'],
    ['CRM_S3_SECRET_KEY', 'shorty', 'at least 8 characters'],
    ['CRM_APP_URL', 'http://crm.example.com', 'must start with https://'],
    ['CRM_APP_URL', 'https://crm.example.com/', 'must be only the address'],
    ['CRM_APP_URL', `https://crm.example.com/${SECRET}`, 'must be only the address'],
  ])('refuses a wrong %s without showing it (%#)', (name, value, reason) => {
    const message = errorOf({ ...valid, [name]: value });
    expect(message).toContain(name);
    expect(message).toContain(reason);
    expect(message).not.toContain(value);
    expect(message).not.toContain(SECRET);
  });
});

describe('guard against AIFekr settings', () => {
  it.each([
    ['CRM_DATABASE_URL', `postgresql://crm:${SECRET}@aifekr.com/crm`],
    ['CRM_DATABASE_URL', `postgresql://crm:${SECRET}@DB.AIFEKR.COM/crm`],
    ['CRM_DATABASE_URL', `postgresql://crm:${SECRET}@db.example.com/aifekr`],
    ['CRM_DATABASE_URL', `postgresql://crm:${SECRET}@db.example.com/ai%66ekr`],
    ['CRM_DATABASE_URL', `postgresql://crm:${SECRET}@db.example.com/ai-platform`],
    ['CRM_DATABASE_URL', `postgresql://aifekr:${SECRET}@db.example.com/crm`],
    ['CRM_DATABASE_URL', `postgresql://crm:${SECRET}@localhost/crm?host=aifekr.com`],
    ['CRM_REDIS_URL', `redis://:${SECRET}@redis.aifekr.com:6379`],
    ['CRM_S3_ENDPOINT', 'https://aifekr-files.example.com'],
    ['CRM_S3_ACCESS_KEY', 'aifekr-files'],
    ['CRM_S3_SECRET_KEY', `aifekr-${SECRET}`],
  ])('refuses %s marked as AIFekr (%#)', (name, value) => {
    const message = errorOf({ ...valid, [name]: value });
    expect(message).toContain(`${name} is marked as belonging to AIFekr`);
    expect(message).not.toContain(value);
    expect(message).not.toContain(SECRET);
  });

  it.each(['file:./dev.db', 'sqlite:///data/app.db'])('refuses the SQLite address %s', (value) => {
    const message = errorOf({ ...valid, CRM_DATABASE_URL: value });
    expect(message).toContain('CRM_DATABASE_URL is a SQLite file address');
    expect(message).not.toContain(value);
  });

  it.each(['DATABASE_URL', '$DATABASE_URL', '${JWT_SECRET}'])(
    'refuses the name %s as a value',
    (value) => {
      const message = errorOf({ ...valid, CRM_S3_SECRET_KEY: value });
      expect(message).toContain('CRM_S3_SECRET_KEY contains the name of a variable');
    },
  );

  it.each(['CRM_DATABASE_URL', 'CRM_REDIS_URL', 'CRM_S3_SECRET_KEY', 'CRM_MASTER_KEY'] as const)(
    'refuses %s when a variable of another project has the same value',
    (name) => {
      const message = errorOf({ ...valid, OTHER_SETTING: valid[name] });
      expect(message).toContain(`${name} has the same value as OTHER_SETTING`);
      expect(message).not.toContain(SECRET);
    },
  );

  it('accepts our own names', () => {
    const ours = {
      ...valid,
      CRM_DATABASE_URL: `postgresql://aifekr_crm:${SECRET}@crm.aifekr.com/aifekr_crm?sslmode=verify-full`,
      CRM_S3_ACCESS_KEY: 'aifekr-crm-files',
    };
    expect(parseEnv(ours)).toEqual(ours);
  });
});

describe('master keys', () => {
  it('accepts a current key and a list of others only for reading', () => {
    const env = parseEnv({ ...valid, CRM_MASTER_KEYS_READONLY: `k1:${OLD_KEY}` });
    expect(masterKeysOf(env)).toEqual([
      { id: 'k2', key: KEY },
      { id: 'k1', key: OLD_KEY },
    ]);
  });

  it.each([
    ['CRM_MASTER_KEY', KEY],
    ['CRM_MASTER_KEY', `K 2:${KEY}`],
    ['CRM_MASTER_KEY', `k2:${KEY.slice(4)}`],
    ['CRM_MASTER_KEY', `k2:${KEY},k1:${OLD_KEY}`],
    ['CRM_MASTER_KEY', `k2:*${KEY}`],
    ['CRM_MASTER_KEYS_READONLY', `k1:${OLD_KEY},${KEY}`],
  ])('refuses a wrong %s without showing it (%#)', (name, value) => {
    const message = errorOf({ ...valid, [name]: value });
    expect(message).toContain(`${name} must`);
    for (const key of [KEY, KEY.slice(4), OLD_KEY]) expect(message).not.toContain(key);
  });

  it.each([`k2:${OLD_KEY}`, `k1:${KEY}`])('refuses a repeated name or key (%#)', (value) => {
    const message = errorOf({ ...valid, CRM_MASTER_KEYS_READONLY: value });
    expect(message).toContain('CRM_MASTER_KEYS_READONLY repeats the name or the key');
  });

  it.each([KEY, `k2:${KEY}`, ` ${KEY} `])('finds the key under another name (%#)', (value) => {
    const message = errorOf({ ...valid, JWT_SECRET: value });
    expect(message).toContain('CRM_MASTER_KEY has the same value as JWT_SECRET');
    expect(message).not.toContain(KEY);
  });

  it('refuses the example key in production, also under another name or as an old key', () => {
    const production = { ...valid, NODE_ENV: 'production' };
    expect(() => parseEnv(production)).not.toThrow();
    for (const wrong of [
      { CRM_MASTER_KEY: `example:${EXAMPLE_MASTER_KEY}` },
      { CRM_MASTER_KEY: `k7:${EXAMPLE_MASTER_KEY}` },
      { CRM_MASTER_KEYS_READONLY: `k1:${EXAMPLE_MASTER_KEY}` },
    ]) {
      const message = errorOf({ ...production, ...wrong });
      expect(message).toContain(`${Object.keys(wrong)[0]} is the public example key`);
      expect(message).not.toContain(EXAMPLE_MASTER_KEY);
      // npm start on a developer's computer says this. .env.example must not.
      const local = { ...production, ...wrong, CRM_ALLOW_EXAMPLE_KEY: 'yes' };
      expect(() => parseEnv(local)).not.toThrow();
    }
    expect(example).not.toContain('CRM_ALLOW_EXAMPLE_KEY');
    expect(parseDotenv(example).CRM_MASTER_KEY).toBe(`example:${EXAMPLE_MASTER_KEY}`);
  });
});

describe('parseSetupEnv', () => {
  const setup = { CRM_DATABASE_OWNER_URL: `postgresql://crm_owner:${SECRET}@localhost/crm` };

  function setupErrorOf(source: Record<string, string | undefined>) {
    try {
      parseSetupEnv(source);
    } catch (error) {
      return String(error);
    }
    throw new Error('parseSetupEnv accepted a wrong environment');
  }

  it('needs only the owner, so a server does not have to know the administrator', () => {
    expect(parseSetupEnv(setup)).toEqual(setup);
    expect(setupErrorOf({})).toContain('CRM_DATABASE_OWNER_URL is missing');
  });

  it.each(['CRM_DATABASE_ADMIN_URL', 'CRM_DATABASE_OWNER_URL', 'CRM_DATABASE_PLATFORM_URL'])(
    'refuses an AIFekr database in %s without showing it',
    (name) => {
      const value = `postgresql://crm:${SECRET}@aifekr.com/crm`;
      const message = setupErrorOf({ ...setup, [name]: value });
      expect(message).toContain(`${name} is marked as belonging to AIFekr`);
      expect(message).not.toContain(SECRET);
    },
  );
});
