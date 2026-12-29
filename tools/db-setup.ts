// Makes the database roles and databases. Safe to run again: it repairs rights and passwords.
// Usage: tsx tools/db-setup.ts [--dev]     --dev also makes the test and shadow databases.
// Needs CRM_DATABASE_ADMIN_URL. Names and passwords come from the other database addresses.
import { existsSync } from 'node:fs';
import { Client, escapeIdentifier, escapeLiteral } from 'pg';
import { parseEnv, parseSetupEnv } from '@/lib/env';
import { databaseName, siblingUrl } from './db-names';

const NO_POWER = 'NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION';
/** The whole stream of changes, and no table. Only the program of the copies signs in with it. */
const STREAM_ONLY = 'NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE REPLICATION';

function passwordOf(variable: string, url: string, role: string) {
  const { username, password } = new URL(url);
  if (username !== role) throw new Error(`${variable} must use the role ${role}.`);
  if (!password) throw new Error(`${variable} has no password.`);
  return decodeURIComponent(password);
}

async function setupRoles(
  admin: Client,
  passwords: Record<string, string>,
  backupPassword: string | null,
  partnerPassword: string | null,
) {
  const make = async (role: string, options: string) => {
    const { rowCount } = await admin.query('select from pg_roles where rolname = $1', [role]);
    await admin.query(`${rowCount ? 'ALTER' : 'CREATE'} ROLE ${role} ${options}`);
  };
  for (const [role, password] of Object.entries(passwords)) {
    await make(role, `LOGIN NOBYPASSRLS ${NO_POWER} PASSWORD ${escapeLiteral(password)}`);
  }
  const way = backupPassword ? `LOGIN PASSWORD ${escapeLiteral(backupPassword)}` : 'NOLOGIN';
  await make('crm_backup', `${STREAM_ONLY} ${way}`);
  // The panel of the resellers. Without its address on this server nobody can sign in with it.
  const door = partnerPassword ? `LOGIN PASSWORD ${escapeLiteral(partnerPassword)}` : 'NOLOGIN';
  await make('crm_partner', `NOBYPASSRLS ${NO_POWER} ${door}`);
  await admin.query("ALTER ROLE crm_partner SET statement_timeout = '30s'");
  // A last limit for a query outside withTenant(), which sets shorter ones itself.
  await admin.query("ALTER ROLE crm_app SET statement_timeout = '30s'");
  await admin.query("ALTER ROLE crm_platform SET statement_timeout = '30s'");
  // Owner of the few functions that must look over all businesses. Nobody can sign in as it.
  await make('crm_definer', `NOLOGIN BYPASSRLS ${NO_POWER} PASSWORD NULL`);
  // Lets a migration give a function to crm_definer. crm_owner does not inherit its rights.
  await admin.query('GRANT crm_definer TO crm_owner WITH INHERIT FALSE, SET TRUE, ADMIN FALSE');
}

async function setupDatabase(admin: Client, name: string) {
  const db = escapeIdentifier(name);
  const { rowCount } = await admin.query('select from pg_database where datname = $1', [name]);
  // As owner of the database crm_owner also owns the schema "public".
  if (!rowCount) await admin.query(`CREATE DATABASE ${db} OWNER crm_owner`);
  await admin.query(`ALTER DATABASE ${db} OWNER TO crm_owner`);
  await admin.query(`REVOKE ALL ON DATABASE ${db} FROM PUBLIC`);
  await admin.query(
    `GRANT CONNECT ON DATABASE ${db} TO crm_app, crm_platform, crm_backup, crm_partner`,
  );
}

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env');
  const env = parseEnv(process.env);
  const { CRM_DATABASE_URL: app } = env;
  const setup = parseSetupEnv(process.env);
  const { CRM_DATABASE_OWNER_URL: owner, CRM_DATABASE_PLATFORM_URL: platform } = setup;
  if (!setup.CRM_DATABASE_ADMIN_URL) throw new Error('CRM_DATABASE_ADMIN_URL is missing.');
  if (!platform) throw new Error('CRM_DATABASE_PLATFORM_URL is missing.');
  const passwords = {
    crm_owner: passwordOf('CRM_DATABASE_OWNER_URL', owner, 'crm_owner'),
    crm_app: passwordOf('CRM_DATABASE_URL', app, 'crm_app'),
    crm_platform: passwordOf('CRM_DATABASE_PLATFORM_URL', platform, 'crm_platform'),
  };
  const backup = setup.CRM_COPIES_DATABASE_URL;
  const backupPassword = backup
    ? passwordOf('CRM_COPIES_DATABASE_URL', backup, 'crm_backup')
    : null;
  const partner = env.CRM_PARTNER_DATABASE_URL;
  const partnerPassword = partner
    ? passwordOf('CRM_PARTNER_DATABASE_URL', partner, 'crm_partner')
    : null;
  const others = [backup, partner].filter((url) => url !== undefined);
  if (new Set([app, owner, platform, ...others].map(databaseName)).size > 1) {
    throw new Error('The database addresses must name the same database.');
  }

  const urls = [owner];
  if (process.argv.includes('--dev')) {
    urls.push(siblingUrl(owner, '_test'), siblingUrl(owner, '_shadow'));
  }

  const admin = new Client({
    connectionString: setup.CRM_DATABASE_ADMIN_URL,
    connectionTimeoutMillis: 5000,
  });
  await admin.connect();
  try {
    await setupRoles(admin, passwords, backupPassword, partnerPassword);
    for (const url of urls) await setupDatabase(admin, databaseName(url));
  } finally {
    await admin.end();
  }
  console.log(`Roles are ready. Databases: ${urls.map(databaseName).join(', ')}.`);
}

main().catch((error: unknown) => {
  console.error(`db:setup failed. ${error instanceof Error ? error.message || error : 'Unknown.'}`);
  process.exit(1);
});
