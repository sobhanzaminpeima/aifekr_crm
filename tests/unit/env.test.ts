import { readFileSync } from 'node:fs';
import { parseEnv as parseDotenv } from 'node:util';
import { describe, expect, it } from 'vitest';
import { parseEnv, parseSetupEnv } from '@/lib/env';
import { envSchema } from '@/lib/env/schema';
import { setupEnvSchema } from '@/lib/env/setup';

const example = readFileSync('.env.example', 'utf8');
const SECRET = 'do-not-show-me';
const valid = {
  CRM_DATABASE_URL: `postgresql://crm:${SECRET}@db.example.com:5432/crm`,
  CRM_REDIS_URL: `redis://:${SECRET}@redis.example.com:6379`,
  CRM_S3_ENDPOINT: 'https://files.example.com',
  CRM_S3_REGION: 'us-east-1',
  CRM_S3_ACCESS_KEY: 'crm-files',
  CRM_S3_SECRET_KEY: `${SECRET}-storage`,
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
    const known = { ...envSchema.shape, ...setupEnvSchema.shape };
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

  it.each(['CRM_DATABASE_URL', 'CRM_REDIS_URL', 'CRM_S3_SECRET_KEY'] as const)(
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
      CRM_DATABASE_URL: `postgresql://aifekr_crm:${SECRET}@crm.aifekr.com/aifekr_crm`,
      CRM_S3_ACCESS_KEY: 'aifekr-crm-files',
    };
    expect(parseEnv(ours)).toEqual(ours);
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
