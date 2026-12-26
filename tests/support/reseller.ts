import type { Client } from 'pg';
import type { PartnerDatabase, PartnerRole, PartnerScope } from '@/lib/db';
import { newBusinesses, newUser } from './database';
import { inBusiness, newMember } from './members';

export type TermsInput = Partial<{
  percent: number;
  maxPercent: number;
  lowPercent: number;
  steps: { from: number; percent: number }[];
  minBusinesses: number;
  /** Days from now. Before it, the minimum does not count. */
  minFrom: number;
  creditLimit: bigint;
  agreed: boolean;
}>;

/** A session of /partner without the sign-in, for tests of what comes after it. Returns its hash. */
export async function partnerSession(owner: Client, memberId: string): Promise<string> {
  const { rows } = await owner.query(
    `with s as (insert into "Session" ("userId", "expiresAt")
        select "userId", now() + interval '1 day' from "ResellerMember" where id = $1 returning id)
     select id::text from s`,
    [memberId],
  );
  const made = await owner.query(
    `insert into "PartnerSession" ("memberId", "sessionId", "tokenHash", "expiresAt")
     values ($1, $2, gen_random_uuid(), now() + interval '8 hours') returning "tokenHash"`,
    [memberId, rows[0].id],
  );
  return made.rows[0].tokenHash;
}

/** Runs statements on the tables of resellers, whose security holds for their owner too. */
export async function asPlatform<T>(owner: Client, fn: () => Promise<T>): Promise<T> {
  const tables = ['Reseller', 'ResellerMember', 'ResellerTerms', 'PartnerSession', 'ResellerBrand'];
  await owner.query('begin');
  try {
    for (const name of tables)
      await owner.query(`alter table "${name}" no force row level security`);
    const result = await fn();
    for (const name of tables) await owner.query(`alter table "${name}" force row level security`);
    await owner.query('commit');
    return result;
  } catch (error) {
    await owner.query('rollback');
    throw error;
  }
}

/** An active reseller in Iran with terms, one person for each role, and short ways to work as them. */
export async function newReseller(owner: Client, db: PartnerDatabase, terms: TermsInput = {}) {
  const made = await asPlatform(owner, async () => {
    const { rows } = await owner.query(
      `insert into "Reseller" (name, region, status) values ('Test', 'iran', 'active') returning id::text`,
    );
    const id = rows[0].id as string;
    const people = {} as Record<PartnerRole, { memberId: string; userId: string; hash: string }>;
    for (const role of ['owner', 'sales', 'finance', 'support'] as const) {
      const userId = await newUser(owner);
      const member = await owner.query(
        `insert into "ResellerMember" ("resellerId", "userId", role, name) values ($1, $2, $3, $3)
         returning id::text`,
        [id, userId, role],
      );
      const memberId = member.rows[0].id as string;
      people[role] = { memberId, userId, hash: await partnerSession(owner, memberId) };
    }
    const agreed = terms.agreed ?? true;
    const written = await owner.query(
      `insert into "ResellerTerms" ("resellerId", percent, "maxPercent", "lowPercent", steps,
         "minBusinesses", "minFrom", "creditLimit", currency, "dueDays", "blockDays", "graceDays",
         "trialDays", "agreedAt", "agreedById")
       values ($1, $2, $3, $4, $5, $6, now() + make_interval(days => $7), $8, 'IRR', 10, 10, 30, 14,
         case when $9 then clock_timestamp() end, case when $9 then $10::uuid end) returning id::text`,
      [
        id,
        terms.percent ?? 30,
        terms.maxPercent ?? 40,
        terms.lowPercent ?? 20,
        JSON.stringify(terms.steps ?? []),
        terms.minBusinesses ?? 0,
        terms.minFrom ?? 0,
        String(terms.creditLimit ?? 10_000_000_000n),
        agreed,
        people.owner.userId,
      ],
    );
    return { id, people, termsId: written.rows[0].id as string };
  });
  const as = async <T>(role: PartnerRole, fn: (s: PartnerScope) => Promise<T>): Promise<T> => {
    let ran = false;
    const result = await db.withPartner(made.people[role].hash, (s) => ((ran = true), fn(s)));
    if (!ran) throw new Error('nobody is there');
    return result as T;
  };
  return { ...made, as };
}
export type TestReseller = Awaited<ReturnType<typeof newReseller>>;

/** A business in Iran on the free plan with an owner, sold by this reseller or by us. */
export async function newClient(owner: Client, resellerId: string | null) {
  const [businessId] = (await newBusinesses(owner, 1, 'iran')) as [string];
  await inBusiness(owner, businessId, async () => {
    await owner.query(
      `insert into "Subscription" ("businessId", "planId", status)
       select $1, id, 'active' from "Plan" where code = 'free'`,
      [businessId],
    );
    await owner.query('update "Business" set "resellerId" = $2 where id = $1', [
      businessId,
      resellerId,
    ]);
  });
  const boss = await newMember(owner, businessId, { role: 'owner' });
  return { businessId, boss };
}
