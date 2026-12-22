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
