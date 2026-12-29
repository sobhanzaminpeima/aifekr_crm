import { existsSync } from 'node:fs';
import { Client, type QueryResult } from 'pg';
import { createClient } from '@/lib/db/client';
import { createDatabase, type Actor, type Limits } from '@/lib/db/database';
import { parseEnv, parseSetupEnv } from '@/lib/env';
import { databaseName, siblingUrl } from '../../tools/db-names';

if (existsSync('.env')) process.loadEnvFile('.env');
const env = parseEnv(process.env);
const setup = parseSetupEnv(process.env);
const testUrl = (name: string, url: string | undefined) => {
  if (!url) throw new Error(`${name} is missing. The integration tests need it.`);
  return siblingUrl(url, '_test');
};

/** Tests use only the test database, never the development data. */
export const urls = {
  owner: testUrl('CRM_DATABASE_OWNER_URL', setup.CRM_DATABASE_OWNER_URL),
  app: testUrl('CRM_DATABASE_URL', env.CRM_DATABASE_URL),
  partner: testUrl('CRM_PARTNER_DATABASE_URL', env.CRM_PARTNER_DATABASE_URL),
  platform: testUrl('CRM_DATABASE_PLATFORM_URL', setup.CRM_DATABASE_PLATFORM_URL),
};
/** Name of the only sign-in role that may be a superuser. */
export const adminRole = setup.CRM_DATABASE_ADMIN_URL
  ? new URL(setup.CRM_DATABASE_ADMIN_URL).username
  : undefined;
export const testDatabaseName = databaseName(urls.owner);

export async function connect(role: keyof typeof urls): Promise<Client> {
  const client = new Client({ connectionString: urls[role], connectionTimeoutMillis: 5000 });
  await client.connect();
  return client;
}

/** A pool of the application role on the test database. */
export const testDatabase = (poolSize = 5, limits?: Limits) =>
  createDatabase(createClient(urls.app, poolSize), limits);

export const actor: Actor = { type: 'system', id: 'test' };

/** Runs `fn` in a transaction that is always rolled back. */
export async function rolledBack<T>(client: Client, fn: () => Promise<T>): Promise<T> {
  await client.query('begin');
  const id = async () =>
    (await client.query('select pg_current_xact_id()::text as id')).rows[0].id as string;
  const mine = await id();
  try {
    const result = await fn();
    // A helper with a transaction of its own ends this one, and the rest would stay for ever.
    // After a refused statement the database says nothing more in it, so it is still the same.
    const now = await id().catch((error) => (error.code === '25P02' ? mine : null));
    if (now !== mine) throw new Error('Something ended the transaction of the test');
    return result;
  } finally {
    await client.query('rollback');
  }
}

export const setTenant = (client: Client, businessId: string) =>
  client.query("select set_config('app.tenant_id', $1, true)", [businessId]);

/** Tries one statement and takes it back. The transaction around it goes on. */
export async function attempt(
  client: Client,
  sql: string,
  values: unknown[] = [],
): Promise<{ rows: number } | { code: string }> {
  await client.query('savepoint attempt');
  try {
    const result: QueryResult = await client.query(sql, values);
    return { rows: result.rowCount ?? 0 };
  } catch (error) {
    return { code: (error as { code?: string }).code ?? 'unknown' };
  } finally {
    await client.query('rollback to savepoint attempt');
  }
}

/** Saves new businesses in the test database and returns their ids. */
export async function newBusinesses(
  owner: Client,
  count: number,
  region: 'iran' | 'international' = 'international',
): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const { rows } = await owner.query('select uuidv7()::text as id');
    const id: string = rows[0].id;
    await owner.query('begin');
    await setTenant(owner, id);
    await owner.query('insert into "Business" ("id", "name", "region") values ($1, $2, $3)', [
      id,
      `Test ${i}`,
      region,
    ]);
    await owner.query('commit');
    ids.push(id);
  }
  return ids;
}

/** Users are global, so no context is needed. */
export async function newUser(owner: Client): Promise<string> {
  const { rows } = await owner.query('insert into "User" default values returning "id"::text');
  return rows[0].id;
}

/**
 * What the database believes about a table that was nearly empty when it looked last: each value is
 * there once. Right after a large import this is so, and a bad statement then takes minutes.
 */
export async function outdateStatistics(owner: Client, columns: Record<string, string[]>) {
  for (const [table, names] of Object.entries(columns))
    for (const name of names)
      await owner.query(
        `select pg_restore_attribute_stats('schemaname', 'public', 'relname', $1::text,
          'attname', $2::text, 'inherited', false, 'null_frac', 0::real, 'avg_width', 16,
          'n_distinct', (-1)::real)`,
        [table, name],
      );
}
