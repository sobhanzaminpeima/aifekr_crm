// Invented people, businesses and customers for a load test. Only for a rehearsal: it writes sessions
// into the database, so it stops where codes are not written into the log (CRM_SMS=log).
// docs/RUNBOOK.md has the command. It prints the cookies for ops/load/run.mjs.
import { Client } from 'pg';
import { hashToken, newToken } from '@/lib/accounts/token';
import { createBusiness } from '@/lib/business/create';
import { closeDatabase, newId, withTenant } from '@/lib/db';

const BUSINESSES = 40;
const MEMBERS = 75;
const CONTACTS = 250;
const SIGNED_IN = 1000;
// Two digits behind the first 9, and the last two. The log shows only these.
const FIRST = [
  ...Array.from({ length: 10 }, (_, i) => 10 + i),
  ...Array.from({ length: 10 }, (_, i) => 30 + i),
];
const phoneOf = (index: number, round: number) =>
  `+989${FIRST[Math.floor(index / 100) % FIRST.length]}5550${round}${String(index % 100).padStart(2, '0')}`;

async function main() {
  const { CRM_SMS, CRM_DATABASE_ADMIN_URL, CRM_DATABASE_OWNER_URL } = process.env;
  if (CRM_SMS !== 'log' || !CRM_DATABASE_ADMIN_URL) throw new Error('Only for a rehearsal.');
  const url = new URL(CRM_DATABASE_ADMIN_URL);
  url.pathname = new URL(CRM_DATABASE_OWNER_URL!).pathname;
  const admin = new Client({ connectionString: url.href });
  await admin.connect();
  const people: { phone: string; cookie?: string }[] = [];
  const total = BUSINESSES * MEMBERS;
  const phones = Array.from({ length: total }, (_, i) => phoneOf(i % 2000, Math.floor(i / 2000)));
  const { rows: users } = await admin.query<{ id: string; phone: string }>(
    `insert into "User" ("name", "phone") select 'load ' || n, p
     from unnest($1::text[]) with ordinality as x(p, n) returning "id", "phone"`,
    [phones],
  );
  for (let b = 0; b < BUSINESSES; b += 1) {
    const members = users.slice(b * MEMBERS, (b + 1) * MEMBERS);
    const [owner, ...others] = members;
    const { businessId } = await createBusiness(
      { withTenant, newId },
      {
        userId: owner!.id,
        name: `load ${b}`,
        region: 'international',
        industry: 'online_business',
        branch: 'main',
      },
    );
    await admin.query(
      `insert into "Membership" ("businessId", "userId", "role", "branchScope", "recordScope")
       select $1, u::uuid, 'manager', 'all', 'all' from unnest($2::text[]) u`,
      [businessId, others.map(({ id }) => id)],
    );
    await admin.query(
      `with branch as (select "id" from "Branch" where "businessId" = $1 limit 1),
       made as (insert into "Contact" ("businessId", "branchId", "ownerId", "name", "searchName", "source")
         select $1, branch."id", ($2::uuid[])[1 + n % cardinality($2::uuid[])],
           'Customer ' || n, 'customer ' || n, 'manual' from branch, generate_series(1, $3) n
         returning "id", "branchId", "ownerId", "name")
       insert into "Task" ("businessId", "branchId", "ownerId", "contactId", "title", "dueAt")
         select $1, "branchId", "ownerId", "id", 'Call ' || "name", now() + interval '30 days' from made`,
      [businessId, members.map(({ id }) => id), CONTACTS],
    );
    for (const { id, phone } of members) {
      if (people.length >= SIGNED_IN) {
        people.push({ phone });
        continue;
      }
      const token = newToken();
      await admin.query(
        `with s as (insert into "Session" ("userId", "currentBusinessId", "expiresAt")
           values ($1, $2, now() + interval '1 day') returning "id")
         insert into "SessionToken" ("tokenHash", "sessionId") select $3, "id" from s`,
        [id, businessId, hashToken(token)],
      );
      people.push({ phone, cookie: `__Host-crm-session=${token}` });
    }
  }
  await admin.query('analyze');
  await admin.end();
  process.stdout.write(JSON.stringify(people));
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Unknown error.');
    process.exitCode = 1;
  })
  .finally(closeDatabase);
