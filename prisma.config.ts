import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';
import { parseSetupEnv } from './src/lib/env';
import { siblingUrl } from './tools/db-names';

if (existsSync('.env')) process.loadEnvFile('.env');

// `prisma generate` runs in `npm ci`, before .env exists, and needs no database.
function datasource() {
  if (process.argv.includes('generate')) return undefined;
  const url = parseSetupEnv(process.env).CRM_DATABASE_OWNER_URL;
  // db:setup makes the shadow database, so crm_owner does not need the right to create databases.
  return { url, shadowDatabaseUrl: siblingUrl(url, '_shadow') };
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: datasource(),
});
