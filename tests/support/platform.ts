import type { Client } from 'pg';
import { connect } from './database';
import { FIXTURE_ANNOUNCEMENT, FIXTURE_STAFF } from './isolation-registry';

// For tests of /admin. The test files run one after the other and share one database, so a test that
// counts the people of the platform calls emptyPlatform() first.

export type StaffInput = {
  id?: string;
  role?: 'owner' | 'support' | 'finance' | 'technical';
  isEmergency?: boolean;
  phone?: string;
};

export const actAsStaff = (client: Client, staffId: string) =>
  client.query("select set_config('app.staff_id', $1, true)", [staffId]);

/** Removes all people of the platform and everything that belongs to them. */
export async function emptyPlatform(owner: Client): Promise<void> {
  await owner.query('begin');
  // The log cannot be emptied otherwise, also not by its owner.
  await owner.query('alter table "SupportLog" disable trigger append_only');
  await owner.query('truncate "PlatformStaff" cascade');
  await owner.query('alter table "SupportLog" enable trigger append_only');
  await owner.query('commit');
}

/**
 * Removes the plans that a test has made. All files share one database, and others count the four
 * plans of the migration. The businesses that had one of them go back to the free plan.
 */
export async function removeTestPlans(owner: Client): Promise<void> {
  const others = `select "id" from "Plan" where "code" not in ('free', 'basic', 'professional', 'enterprise')`;
  await owner.query('begin');
  // Prices are only added, and the owner of the tables sees no row of a business otherwise.
  await owner.query('alter table "PlanPrice" disable trigger append_only');
  await owner.query('alter table "Subscription" no force row level security');
  await owner.query(`update "Subscription" set "planPriceId" = null,
    "planId" = (select "id" from "Plan" where "code" = 'free') where "planId" in (${others})`);
  for (const table of ['PlanPrice', 'PlanLimit', 'PlanModule']) {
    await owner.query(`delete from "${table}" where "planId" in (${others})`);
  }
  await owner.query(`delete from "Plan" where "id" in (${others})`);
  await owner.query('alter table "Subscription" force row level security');
  await owner.query('alter table "PlanPrice" enable trigger append_only');
  await owner.query('commit');
}

/** Adds one person as an owner of the platform would, or as the very first one. Returns the id. */
export async function newStaff(owner: Client, input: StaffInput = {}): Promise<string> {
  const { id = null, role = 'support', isEmergency = false, phone = null } = input;
  const add = async (kind: string, wantedId: string | null) => {
    const { rows } = await owner.query(
      `insert into "PlatformStaff" ("id", "login", "name", "role", "isEmergency", "phone")
       values (coalesce($1, uuidv7()), 't-' || right(gen_random_uuid()::text, 12), 'Test', $2, $3, $4)
       returning "id"::text`,
      [wantedId, kind, isEmergency && kind === role, kind === role ? phone : null],
    );
    return rows[0].id as string;
  };
  await owner.query('begin');
  try {
    const find = `select "id"::text from "PlatformStaff"
      where "role" = 'owner' and "status" = 'active' order by "id" limit 1`;
    let boss: string | undefined = (await owner.query(find)).rows[0]?.id;
    let made: string | undefined;
    if (!boss) {
      if (role === 'owner' && !isEmergency) boss = made = await add('owner', id);
      else boss = await add('owner', null);
    }
    if (!made) {
      await actAsStaff(owner, boss);
      made = await add(role, id);
    }
    await owner.query('commit');
    return made;
  } catch (error) {
    await owner.query('rollback');
    throw error;
  }
}

/** What the fixtures of the isolation test refer to. */
export async function addPlatformRows(owner: Client): Promise<void> {
  const { rowCount } = await owner.query('select from "PlatformStaff" where "id" = $1', [
    FIXTURE_STAFF,
  ]);
  if (!rowCount) await newStaff(owner, { id: FIXTURE_STAFF });
  const platform = await connect('platform');
  try {
    await platform.query(
      `insert into "Announcement"
         ("id", "kind", "titleFa", "titleEn", "textFa", "textEn", "startsAt", "createdById")
       values ($1, 'news', 'Test', 'Test', 'Test', 'Test', now(), $2) on conflict do nothing`,
      [FIXTURE_ANNOUNCEMENT, FIXTURE_STAFF],
    );
  } finally {
    await platform.end();
  }
}

/** A session of /admin without the sign-in, for tests of what comes after it. Returns its id. */
export async function newStaffSession(owner: Client, staffId: string): Promise<string> {
  const { rows } = await owner.query(
    `insert into "PlatformSession" ("staffId", "tokenHash", "provedWith", "expiresAt")
     values ($1, gen_random_uuid(), 'passkey', now() + interval '1 hour') returning "id"::text`,
    [staffId],
  );
  return rows[0].id;
}
