// Fills the local database with invented data. Safe to run again. Never for production.
import { existsSync } from 'node:fs';
import { Client } from 'pg';
import { createBusiness } from '@/lib/business/create';
import { closeDatabase, openPlatform, withTenant, type Actor } from '@/lib/db';
import { parseEnv, parseSetupEnv } from '@/lib/env';
import { addSolarHolidays } from '@/lib/holidays/platform';
import { dayIn, partsOf } from '@/lib/time';

// Fixed ids make a second run find the same rows.
const BOTH = '01900000-0000-7000-8000-000000000001';
const SECOND = '01900000-0000-7000-8000-000000000002';
// The usual placeholder, and a number of the range that is reserved for films. Nothing is sent.
const MANAGER = '01900000-0000-7000-8000-000000000003';
const SELLER = '01900000-0000-7000-8000-000000000004';
const CASHIER = '01900000-0000-7000-8000-000000000005';
const PEOPLE = [
  { id: BOTH, name: 'نگار راد', phone: '+989121234567' },
  { id: SECOND, name: 'Sam Rivera', phone: '+12025550123' },
  { id: MANAGER, name: 'آرش کیان', phone: '+12025550124' },
  { id: SELLER, name: 'مینا سپهر', phone: '+12025550125' },
  { id: CASHIER, name: 'پویا نیک', phone: '+12025550126' },
];
/** The second branch of the first shop, where the seller and the cashier work. */
const NORTH = { id: '01900000-0000-7000-8000-0000000000a2', name: 'شعبه‌ی شمال' };
const BUSINESSES = [
  {
    id: '01900000-0000-7000-8000-00000000000a',
    name: 'فروشگاه نمونه بهار',
    region: 'iran',
    branch: 'شعبه‌ی مرکزی',
    owner: BOTH,
    members: { [MANAGER]: 'manager', [SELLER]: 'seller', [CASHIER]: 'cashier' },
  },
  {
    id: '01900000-0000-7000-8000-00000000000b',
    name: 'Example Studio',
    region: 'international',
    branch: 'Main branch',
    owner: SECOND,
    members: { [BOTH]: 'manager' },
  },
] as const;
const INDUSTRY = 'online_business';
const actor: Actor = { type: 'system', id: 'seed' };

/** Works as the owner of the tables, because the application may not change people and members. */
async function asOwner(work: (owner: Client) => Promise<void>) {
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
    await owner.query('begin');
    await work(owner);
    await owner.query('commit');
  } finally {
    await owner.end();
  }
}

async function seedUsers(owner: Client) {
  for (const { id, name, phone } of PEOPLE) {
    // A name that somebody typed in the meantime stays.
    const sql = `insert into "User" ("id", "name", "phone") values ($1, $2, $3)
      on conflict ("id") do update
      set "phone" = excluded."phone", "name" = coalesce("User"."name", excluded."name")`;
    await owner.query(sql, [id, name, phone]);
  }
}

async function seedMembers(owner: Client) {
  for (const { id, members } of BUSINESSES) {
    await owner.query("select set_config('app.tenant_id', $1, true)", [id]);
    // More than the free plan, because the modules and more than one person must be seen.
    await owner.query(
      `update "Subscription" s set "planId" = p."id", "updatedAt" = now()
       from "Plan" p where s."businessId" = $1 and p."code" = 'professional'`,
      [id],
    );
    for (const [userId, role] of Object.entries(members)) {
      const isNorth = role === 'seller' || role === 'cashier';
      const sql = `insert into "Membership"
          ("businessId", "userId", "role", "branchScope", "recordScope") values ($1, $2, $3, $4, $5)
        on conflict ("businessId", "userId") do update
        set "role" = excluded."role", "status" = 'active', "branchScope" = excluded."branchScope",
          "recordScope" = excluded."recordScope", "deactivatedAt" = null, "recordsToId" = null
        returning "id"`;
      const scopes = [isNorth ? 'chosen' : 'all', role === 'seller' ? 'own' : 'all'];
      const { rows } = await owner.query(sql, [id, userId, role, ...scopes]);
      if (!isNorth) continue;
      await owner.query(
        `insert into "Branch" ("id", "businessId", "name", "createdByType", "createdById")
         values ($1, $2, $3, 'system', 'seed')
         on conflict ("id") do update set "deletedAt" = null`,
        [NORTH.id, id, NORTH.name],
      );
      await owner.query(
        `insert into "MembershipBranch" ("businessId", "membershipId", "branchId")
         values ($1, $2, $3) on conflict do nothing`,
        [id, rows[0].id, NORTH.id],
      );
    }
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
  await asOwner(seedUsers);
  await seedHolidays();
  for (const { id, name, region, branch, owner } of BUSINESSES) {
    const exists = await withTenant({ businessId: id, actor }, ({ tx }) => tx.business.count());
    if (exists) continue;
    const db = { withTenant, newId: async () => id };
    await createBusiness(db, { userId: owner, name, region, industry: INDUSTRY, branch });
  }
  await asOwner(seedMembers);
  console.log(`Seed is ready: ${BUSINESSES.length} businesses.`);
}

main()
  .catch((error: unknown) => {
    console.error(`db:seed failed. ${error instanceof Error ? error.message : 'Unknown error.'}`);
    process.exitCode = 1;
  })
  .finally(closeDatabase);
