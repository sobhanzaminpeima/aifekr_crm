import { spawnSync } from 'node:child_process';
import { connect, testDatabaseName, urls } from './database';

/** Empties the test database and runs every migration again, as crm_owner. */
export default async function prepareDatabase() {
  if (!testDatabaseName.endsWith('_test')) throw new Error('This is not a test database.');
  const owner = await connect('owner').catch((cause: unknown) => {
    const help = 'Run: npm run services:up, then: npm run db:setup';
    throw new Error(`The test database does not answer. ${help}`, { cause });
  });
  try {
    // One table after the other: all of them in one step need more locks than the server has.
    const { rows } = await owner.query<{ name: string }>(
      `select format('%I', relname) as name from pg_class
       where relnamespace = to_regnamespace('public') and relkind = 'r'`,
    );
    for (const { name } of rows) await owner.query(`drop table if exists public.${name} cascade`);
    await owner.query('drop schema public cascade');
    await owner.query('create schema public');
  } finally {
    await owner.end();
  }
  const args = ['node_modules/prisma/build/index.js', 'migrate', 'deploy'];
  const result = spawnSync(process.execPath, args, {
    encoding: 'utf8',
    env: { ...process.env, CRM_DATABASE_OWNER_URL: urls.owner },
  });
  if (result.status !== 0) throw new Error(`The migrations failed.\n${result.stderr}`);
}
