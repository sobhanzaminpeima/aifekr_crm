// Fills the local database with invented data. Safe to run again. Never for production.
import { existsSync } from 'node:fs';
import { Client } from 'pg';
import { writeAudit } from '@/lib/audit';
import { closeDatabase, openPlatform, withTenant, type Actor } from '@/lib/db';
import { parseEnv, parseSetupEnv } from '@/lib/env';
import { addSolarHolidays } from '@/lib/holidays/platform';
import { dayIn, partsOf } from '@/lib/time';

// Fixed ids make a second run find the same rows.
const USERS = {
  both: '01900000-0000-7000-8000-000000000001',
  second: '01900000-0000-7000-8000-000000000002',
};
const BUSINESSES = [
  {
    id: '01900000-0000-7000-8000-00000000000a',
    name: 'فروشگاه نمونه بهار',
    region: 'iran',
    members: [USERS.both],
  },
  {
    id: '01900000-0000-7000-8000-00000000000b',
    name: 'Example Studio',
    region: 'international',
    members: [USERS.both, USERS.second],
  },
] as const;
const actor: Actor = { type: 'system', id: 'seed' };

/** People are global, and the application may not add them yet. So the owner of the tables does. */
async function seedUsers() {
  const url = parseSetupEnv(process.env).CRM_DATABASE_OWNER_URL;
  const { CRM_DATABASE_PLATFORM_URL: platform = url } = parseSetupEnv(process.env);
  const app = parseEnv(process.env).CRM_DATABASE_URL;
  const hosts = [url, app, platform].map((u) => new URL(u).hostname);
  if (hosts.some((host) => !['127.0.0.1', 'localhost', '[::1]'].includes(host))) {
    throw new Error('The seed is only for a database on this computer.');
  }
  const owner = new Client({ connectionString: url, connectionTimeoutMillis: 5000 });
  await owner.connect();
  try {
    const sql = 'insert into "User" ("id") select unnest($1::uuid[]) on conflict do nothing';
    await owner.query(sql, [Object.values(USERS)]);
  } finally {
    await owner.end();
  }
}

/** Last year, this year and the next. Without the lunar holidays, which nobody can calculate. */
async function seedHolidays() {
  const url = parseSetupEnv(process.env).CRM_DATABASE_PLATFORM_URL;
  if (!url) throw new Error('CRM_DATABASE_PLATFORM_URL is missing.');
  const { year } = partsOf(dayIn(new Date(), 'Asia/Tehran'), 'jalali');
  const platform = openPlatform(url);
  try {
    for (const each of [year - 1, year, year + 1]) {
      await platform.withPlatform(actor, (scope) => addSolarHolidays(scope, each));
    }
  } finally {
    await platform.close();
  }
}

async function main() {
  if (existsSync('.env')) process.loadEnvFile('.env');
  await seedUsers();
  await seedHolidays();
  for (const { id, members, ...business } of BUSINESSES) {
    await withTenant({ businessId: id, actor }, async (scope) => {
      const { count } = await scope.tx.business.createMany({
        data: [{ id, ...business }],
        skipDuplicates: true,
      });
      await scope.tx.membership.createMany({
        data: members.map((userId) => ({ businessId: id, userId })),
        skipDuplicates: true,
      });
      if (count === 1) {
        await writeAudit(scope, {
          action: 'business.create',
          targetType: 'Business',
          targetId: id,
          after: business,
        });
      }
    });
  }
  console.log(`Seed is ready: ${BUSINESSES.length} businesses.`);
}

main()
  .catch((error: unknown) => {
    console.error(`db:seed failed. ${error instanceof Error ? error.message : 'Unknown error.'}`);
    process.exitCode = 1;
  })
  .finally(closeDatabase);
