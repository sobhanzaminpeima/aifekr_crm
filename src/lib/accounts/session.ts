import { writeAudit, writePlatformAudit } from '@/lib/audit';
import { accessOf } from '@/lib/access';
import type { AccountsScope, Actor, Database, ProofMeans } from '@/lib/db';
import { Prisma } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { endBegun } from '@/lib/security/begun';
import { z } from 'zod';
import { hashToken, isToken, newToken } from './token';

const HOUR = 60 * 60;
/** The absolute end, whatever the person does. */
export const SESSION_SECONDS = 30 * 24 * HOUR;
/** Without any request for this long, the session ends too. */
export const IDLE_SECONDS = 7 * 24 * HOUR;
/** A token gets a successor after this time. */
export const ROTATE_SECONDS = HOUR;
/** Requests that were on their way with the older token still count for this long. */
export const GRACE_SECONDS = 60;
/** For this long after a proof a person may do sensitive things. See ./proof.ts. */
export const PROOF_SECONDS = 10 * 60;
/** Not every request writes that the person was here. */
const SEEN_SECONDS = 5 * 60;

export type SignedIn = Readonly<{
  sessionId: string;
  userId: string;
  name: string | null;
  /** The business where the person works now. It gives no right: accessOf() decides that. */
  businessId: string | null;
  /** Showed who it is within the last minutes. Ask requireProof(), which also gives the pass. */
  provedNow: boolean;
}>;

type Tx = AccountsScope['tx'];
type EndReason =
  | 'sign_out'
  | 'sign_out_everywhere'
  | 'new_sign_in'
  | 'reuse'
  | 'account_closed'
  | 'left_business'
  | 'new_password'
  | 'new_phone'
  | 'new_factor'
  | 'factor_removed';

const ago = (seconds: number) =>
  Prisma.sql`clock_timestamp() - make_interval(secs => ${seconds}::int)`;
/** For a query with "Session" as s. */
const IS_LIVE = Prisma.sql`(s."endedAt" is null and s."expiresAt" > clock_timestamp()
  and s."lastSeenAt" > ${ago(IDLE_SECONDS)})`;

type Found = {
  sessionId: string;
  userId: string;
  businessId: string | null;
  live: boolean;
  /** Replaced, and the time for requests on their way is over. */
  stale: boolean;
  unused: boolean;
  quiet: boolean;
  proved: boolean;
};

async function find(tx: Tx, token: string): Promise<Found | undefined> {
  const [row] = await tx.$queryRaw<Found[]>`
    select s."id"::text as "sessionId", s."userId"::text, s."currentBusinessId"::text as "businessId",
      ${IS_LIVE} as live,
      coalesce(t."replacedAt" <= ${ago(GRACE_SECONDS)}, false) as stale,
      t."firstUsedAt" is null as unused,
      s."lastSeenAt" < ${ago(SEEN_SECONDS)} as quiet,
      coalesce(s."provedAt" > ${ago(PROOF_SECONDS)}, false) as proved
    from "SessionToken" t join "Session" s on s."id" = t."sessionId"
    where t."tokenHash" = ${hashToken(token)}`;
  return row;
}

/** Ends sessions that are still open, and writes one line for each into the log of the platform. */
async function end(tx: Tx, actor: Actor, which: Prisma.Sql, reason: EndReason): Promise<number> {
  // Always in the same order, so that two requests never wait for each other.
  await tx.$queryRaw`
    select 1 as one from "Session" s where s."endedAt" is null and ${which}
    order by s."id" for update`;
  const rows = await tx.$queryRaw<{ id: string; userId: string }[]>`
    update "Session" s set "endedAt" = clock_timestamp(), "endReason" = ${reason}
    where s."endedAt" is null and ${which}
    returning s."id"::text, s."userId"::text`;
  for (const { id, userId } of rows) {
    await writePlatformAudit(
      { tx, actor },
      {
        action: reason === 'reuse' ? 'session.stolen' : 'session.end',
        targetType: 'Session',
        targetId: id,
        after: { userId, reason },
      },
    );
  }
  return rows.length;
}

const SYSTEM: Actor = { type: 'system', id: 'session' };
const byId = (id: string) => Prisma.sql`s."id" = ${id}::uuid`;

/**
 * Ends sessions of one person inside the transaction of a change: one, all, or all but the one that
 * made the change. Returns how many.
 */
export const endSessionsOf = (
  tx: Tx,
  actor: Actor,
  userId: string,
  reason: EndReason,
  { only, except }: { only?: string; except?: string } = {},
): Promise<number> => {
  const one = only ? Prisma.sql`and s."id" = ${only}::uuid` : Prisma.empty;
  const others = except ? Prisma.sql`and s."id" <> ${except}::uuid` : Prisma.empty;
  return end(tx, actor, Prisma.sql`s."userId" = ${userId}::uuid ${one} ${others}`, reason);
};

/** The other sessions of this person must show again who is there before anything sensitive. */
export const endProofsOf = (tx: Tx, userId: string, { except }: { except: string }) =>
  tx.$queryRaw`
    update "Session" set "provedAt" = null, "provedWith" = null
    where "userId" = ${userId}::uuid and "id" <> ${except}::uuid and "endedAt" is null
      and "provedAt" is not null`;

/** Was the last proof of this session just now, and more than a code by SMS or a password? */
export async function hasStrongProof(
  tx: Tx,
  { sessionId, userId }: Pick<SignedIn, 'sessionId' | 'userId'>,
): Promise<boolean> {
  const rows = await tx.$queryRaw<unknown[]>`
    select 1 as one from "Session" s
    where s."id" = ${sessionId}::uuid and s."userId" = ${userId}::uuid and ${IS_LIVE}
      and s."provedAt" > ${ago(PROOF_SECONDS)}
      and s."provedWith" in ('passkey', 'authenticator', 'recovery_code')`;
  return rows.length > 0;
}

export type LiveSession = {
  sessionId: string;
  name: string | null;
  deviceId: string | null;
  createdAt: Date;
  lastSeenAt: Date;
};
/** The open sessions of one person, the last used first. */
export const liveSessionsOf = (tx: Tx, userId: string) =>
  tx.$queryRaw<LiveSession[]>`
    select s."id"::text as "sessionId", s."name", s."deviceId"::text, s."createdAt", s."lastSeenAt"
    from "Session" s where s."userId" = ${userId}::uuid and ${IS_LIVE}
    order by s."lastSeenAt" desc, s."id" desc limit 100`;

/** After a right proof. Always a new session with a new token, also when there was one before. */
export async function startSession(
  tx: Tx,
  input: {
    userId: string;
    oldToken?: string;
    /** The strongest proof of this sign-in. */
    provedWith: ProofMeans;
    /** For the list of devices. */
    deviceId?: string;
    name?: string;
  },
): Promise<string> {
  const { userId, oldToken, provedWith, deviceId = null, name = null } = input;
  const actor: Actor = { type: 'user', id: userId };
  const old = isToken(oldToken) ? await find(tx, oldToken) : undefined;
  if (old) await end(tx, actor, byId(old.sessionId), 'new_sign_in');

  const token = newToken();
  const [row] = await tx.$queryRaw<{ id: string }[]>`
    insert into "Session" ("userId", "expiresAt", "provedAt", "provedWith", "deviceId", "name")
    values (${userId}::uuid, clock_timestamp() + make_interval(secs => ${SESSION_SECONDS}::int),
      clock_timestamp(), ${provedWith}::"ProofMeans", ${deviceId}::uuid, ${name})
    returning "id"::text`;
  await tx.$queryRaw`
    insert into "SessionToken" ("tokenHash", "sessionId")
    values (${hashToken(token)}, ${row!.id}::uuid)`;
  await writePlatformAudit(
    { tx, actor },
    {
      action: 'sign_in.success',
      targetType: 'Session',
      targetId: row!.id,
      after: { provedWith },
    },
  );
  return token;
}

/**
 * The person of this session has just shown again who it is. Call it in the transaction that checked
 * the proof. False: the session has ended in the meantime.
 */
export async function markProved(
  tx: Tx,
  { sessionId, userId }: Pick<SignedIn, 'sessionId' | 'userId'>,
  provedWith: ProofMeans,
): Promise<boolean> {
  const rows = await tx.$queryRaw<unknown[]>`
    update "Session" s set "provedAt" = clock_timestamp(), "provedWith" = ${provedWith}::"ProofMeans"
    where s."id" = ${sessionId}::uuid and s."userId" = ${userId}::uuid and ${IS_LIVE}
    returning 1 as one`;
  if (rows.length === 0) return false;
  await writePlatformAudit(
    { tx, actor: { type: 'user', id: userId } },
    {
      action: 'session.proved_again',
      targetType: 'Session',
      targetId: sessionId,
      after: { provedWith },
    },
  );
  return true;
}

/**
 * How a token changes. After an hour the next page brings a successor. The older token stays good
 * until the successor comes back for the first time, because on a weak line the answer with the new
 * cookie can be lost. From then on the older one is good for one more minute, for requests that were
 * on their way. After that, whoever shows it has a copy: either the visitor or a thief. Nobody can
 * know which, so the session ends for both.
 */
export function createSessions(db: Pick<Database, 'withAccounts' | 'withTenant'>) {
  /** Who has this token, read fresh from the database. null: nobody is signed in. */
  async function open(token: string | undefined): Promise<SignedIn | null> {
    if (!isToken(token)) return null;
    return db.withAccounts(async ({ tx, readAs }) => {
      const found = await find(tx, token);
      if (!found?.live) return null;
      const { sessionId, userId, businessId } = found;
      const { user } = await readAs(userId);
      const person = await user.findUnique({
        where: { id: userId },
        select: { name: true, status: true },
      });
      // Before anything here locks a row: this one ends the sessions of all devices. They stay
      // ended when the account is opened again.
      if (person?.status !== 'active') {
        await end(tx, SYSTEM, Prisma.sql`s."userId" = ${userId}::uuid`, 'account_closed');
        return null;
      }
      if (found.stale) {
        await end(tx, SYSTEM, byId(sessionId), 'reuse');
        return null;
      }
      if (found.unused) {
        // One after the other, also when a page sends several requests at once.
        await tx.$queryRaw`
          select 1 as one from "Session" where "id" = ${sessionId}::uuid for update`;
        await tx.$queryRaw`
          update "SessionToken" set
            "firstUsedAt" = case when "tokenHash" = ${hashToken(token)}
              then clock_timestamp() else "firstUsedAt" end,
            "replacedAt" = case when "tokenHash" = ${hashToken(token)}
              then "replacedAt" else clock_timestamp() end
          where "sessionId" = ${sessionId}::uuid and "replacedAt" is null
            and exists (select from "SessionToken" t
              where t."tokenHash" = ${hashToken(token)}
                and t."firstUsedAt" is null and t."replacedAt" is null)`;
      }
      if (found.quiet) {
        await tx.$queryRaw`
          update "Session" set "lastSeenAt" = clock_timestamp() where "id" = ${sessionId}::uuid`;
      }
      return Object.freeze({
        sessionId,
        userId,
        name: person.name,
        businessId,
        provedNow: found.proved,
      });
    });
  }

  /**
   * A successor for this token when it is time, otherwise null. At most one in a minute. `now`:
   * without waiting for the hour, after somebody has shown again who it is.
   */
  async function rotate(
    token: string | undefined,
    { now = false }: { now?: boolean } = {},
  ): Promise<string | null> {
    if (!isToken(token)) return null;
    return db.withAccounts(async ({ tx }) => {
      const [session] = await tx.$queryRaw<{ id: string }[]>`
        update "Session" s set "rotatedAt" = clock_timestamp()
        from "SessionToken" t
        where t."tokenHash" = ${hashToken(token)} and t."sessionId" = s."id"
          and t."replacedAt" is null and t."createdAt" < ${ago(now ? 0 : ROTATE_SECONDS)}
          and s."rotatedAt" < ${ago(GRACE_SECONDS)} and ${IS_LIVE}
        returning s."id"::text`;
      if (!session) return null;
      const next = newToken();
      await tx.$queryRaw`
        insert into "SessionToken" ("tokenHash", "sessionId", "createdAt")
        values (${hashToken(next)}, ${session.id}::uuid, clock_timestamp())`;
      return next;
    });
  }

  async function signOut(token: string | undefined): Promise<void> {
    if (!isToken(token)) return;
    await db.withAccounts(async ({ tx }) => {
      const found = await find(tx, token);
      if (!found) return;
      const actor: Actor = { type: 'user', id: found.userId };
      await end(tx, actor, byId(found.sessionId), 'sign_out');
    });
  }

  /** Ends every session of a person, or all but one. Returns how many. */
  const signOutEverywhere = (userId: string, actor: Actor, exceptSessionId?: string) =>
    db.withAccounts(async ({ tx }) => {
      await endBegun(tx, userId);
      return endSessionsOf(tx, actor, userId, 'sign_out_everywhere', { except: exceptSessionId });
    });

  /**
   * After somebody lost the place in a business: ends the sessions that work there. Those in other
   * businesses go on, because this business has no say about them. The access itself is gone at once
   * without this, see accessOf().
   */
  const signOutOf = (businessId: string, userId: string, actor: Actor) =>
    db.withAccounts(({ tx }) => {
      const which = Prisma.sql`s."userId" = ${userId}::uuid
        and s."currentBusinessId" = ${businessId}::uuid`;
      return end(tx, actor, which, 'left_business');
    });

  /** The businesses in which this person is an active member, by name. */
  const businessesOf = (userId: string) =>
    db.withAccounts(async ({ readAs }) => {
      const own = await readAs(userId);
      const members = await own.membership.findMany({
        where: { userId, status: 'active' },
        select: { businessId: true, role: true },
      });
      const businesses = await own.business.findMany({
        where: { id: { in: members.map(({ businessId }) => businessId) } },
        select: { id: true, name: true, status: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      });
      return businesses.map(({ id, name, status }) => ({
        id,
        name,
        isOpen: status === 'active',
        role: members.find(({ businessId }) => businessId === id)!.role,
      }));
    });

  /**
   * Changes the business in which the person works. One where the person has no access gives the same
   * error as one that does not exist.
   */
  async function enter({ sessionId, userId }: SignedIn, businessId: string): Promise<void> {
    if (!z.uuid().safeParse(businessId).success) throw new AppError('not_found');
    const actor: Actor = { type: 'user', id: userId };
    await db.withTenant({ businessId, actor }, async (scope) => {
      const access = await accessOf(scope);
      if (!access) throw new AppError('not_found');
      await writeAudit(scope, {
        action: 'member.enter',
        targetType: 'Membership',
        targetId: access.membershipId,
      });
    });
    await db.withAccounts(
      ({ tx }) => tx.$queryRaw`
        update "Session" set "currentBusinessId" = ${businessId}::uuid
        where "id" = ${sessionId}::uuid and "userId" = ${userId}::uuid and "endedAt" is null`,
    );
  }

  return { open, rotate, signOut, signOutEverywhere, signOutOf, businessesOf, enter };
}

export type Sessions = ReturnType<typeof createSessions>;
