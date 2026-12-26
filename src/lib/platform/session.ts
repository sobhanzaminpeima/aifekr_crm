import { writePlatformAudit } from '@/lib/audit';
import { Prisma, type Actor, type Platform, type PlatformRole, type PlatformScope } from '@/lib/db';
import { hashToken, isToken, newToken } from '@/lib/accounts/token';

const HOUR = 60 * 60;
/** The absolute end: one working day. The database allows no more than 12 hours. */
export const ADMIN_SESSION_SECONDS = 8 * HOUR;
/** Without any request for this long, the session ends too. */
export const ADMIN_IDLE_SECONDS = 30 * 60;
/** For this long after a proof a person may do sensitive things. Half as long as in /app. */
export const ADMIN_PROOF_SECONDS = 5 * 60;
const SEEN_SECONDS = 60;

/** What is enough for /admin. A code by SMS and a password alone are not. */
export type StrongMeans = 'passkey' | 'authenticator' | 'recovery_code';

export type StaffSession = Readonly<{
  sessionId: string;
  staffId: string;
  name: string;
  role: PlatformRole;
  isEmergency: boolean;
  /** Showed who it is within the last minutes. See ./proof.ts. */
  provedNow: boolean;
}>;

export type StaffEndReason =
  | 'sign_out'
  | 'sign_out_everywhere'
  | 'new_sign_in'
  | 'account_closed'
  | 'role_changed'
  | 'new_password'
  | 'new_factor'
  | 'by_colleague';

type Tx = PlatformScope['tx'];
const SYSTEM: Actor = { type: 'system', id: 'platform-session' };

const ago = (seconds: number) =>
  Prisma.sql`clock_timestamp() - make_interval(secs => ${seconds}::int)`;
/** For a query with "PlatformSession" as s. */
const IS_LIVE = Prisma.sql`(s."endedAt" is null and s."expiresAt" > clock_timestamp()
  and s."lastSeenAt" > ${ago(ADMIN_IDLE_SECONDS)})`;

/** Ends sessions of one person, in the transaction of a change. Returns how many. */
export async function endStaffSessions(
  { tx, actor }: Pick<PlatformScope, 'tx' | 'actor'>,
  staffId: string,
  reason: StaffEndReason,
  { only, except }: { only?: string; except?: string } = {},
): Promise<number> {
  const which = Prisma.sql`s."staffId" = ${staffId}::uuid and s."endedAt" is null
    ${only ? Prisma.sql`and s."id" = ${only}::uuid` : Prisma.empty}
    ${except ? Prisma.sql`and s."id" <> ${except}::uuid` : Prisma.empty}`;
  // Always in the same order, so that two requests never wait for each other.
  await tx.$queryRaw`
    select 1 as one from "PlatformSession" s where ${which} order by s."id" for no key update`;
  const rows = await tx.$queryRaw<{ id: string }[]>`
    update "PlatformSession" s set "endedAt" = clock_timestamp(), "endReason" = ${reason}
    where ${which} returning s."id"::text`;
  for (const { id } of rows) {
    await writePlatformAudit(
      { tx, actor },
      {
        action: 'platform_session.end',
        targetType: 'PlatformSession',
        targetId: id,
        after: { staffId, reason },
      },
    );
  }
  return rows.length;
}

/**
 * After a complete sign-in, never before: with a passkey, or with the password and a second factor.
 * Always a new session with a new token. Returns the token for adminCookie().
 */
export async function startStaffSession(
  scope: Pick<PlatformScope, 'tx' | 'actor'>,
  input: {
    staffId: string;
    provedWith: StrongMeans;
    oldToken?: string;
    deviceId?: string;
    /** For the list of devices. */
    name?: string;
    address?: string | null;
  },
): Promise<{ token: string; sessionId: string }> {
  const { tx } = scope;
  const { staffId, provedWith, oldToken, deviceId = null, name = null, address = null } = input;
  const actor: Actor = { type: 'support', id: staffId };
  if (isToken(oldToken)) {
    const old = await tx.platformSession.findUnique({
      where: { tokenHash: hashToken(oldToken) },
      select: { id: true, staffId: true },
    });
    if (old) await endStaffSessions({ tx, actor }, old.staffId, 'new_sign_in', { only: old.id });
  }
  const token = newToken();
  const [row] = await tx.$queryRaw<{ id: string }[]>`
    insert into "PlatformSession"
      ("staffId", "tokenHash", "provedWith", "deviceId", "name", "address", "expiresAt")
    values (${staffId}::uuid, ${hashToken(token)}, ${provedWith}::"ProofMeans", ${deviceId}::uuid,
      ${name}, ${address}, clock_timestamp() + make_interval(secs => ${ADMIN_SESSION_SECONDS}::int))
    returning "id"::text`;
  await writePlatformAudit(
    { tx, actor },
    {
      action: 'platform_sign_in.success',
      targetType: 'PlatformSession',
      targetId: row!.id,
      after: { provedWith, name, address },
    },
  );
  return { token, sessionId: row!.id };
}

/**
 * The person of this session has just shown again who it is. Call it in the transaction that checked
 * the proof. False: the session has ended in the meantime.
 */
export async function markStaffProved(
  { tx }: { tx: Tx },
  { sessionId, staffId }: Pick<StaffSession, 'sessionId' | 'staffId'>,
  provedWith: StrongMeans,
): Promise<boolean> {
  const rows = await tx.$queryRaw<unknown[]>`
    update "PlatformSession" s
    set "provedAt" = clock_timestamp(), "provedWith" = ${provedWith}::"ProofMeans"
    where s."id" = ${sessionId}::uuid and s."staffId" = ${staffId}::uuid and ${IS_LIVE}
    returning 1 as one`;
  if (rows.length === 0) return false;
  await writePlatformAudit(
    { tx, actor: { type: 'support', id: staffId } },
    {
      action: 'platform_session.proved_again',
      targetType: 'PlatformSession',
      targetId: sessionId,
      after: { provedWith },
    },
  );
  return true;
}

export type LiveStaffSession = {
  sessionId: string;
  staffId: string;
  name: string | null;
  address: string | null;
  createdAt: Date;
  lastSeenAt: Date;
};
/** The open sessions of one person, or of everybody. The last used first. */
export const liveStaffSessions = (tx: Tx, staffId?: string) =>
  tx.$queryRaw<LiveStaffSession[]>`
    select s."id"::text as "sessionId", s."staffId"::text, s."name", s."address", s."createdAt",
      s."lastSeenAt"
    from "PlatformSession" s
    where ${IS_LIVE} ${staffId ? Prisma.sql`and s."staffId" = ${staffId}::uuid` : Prisma.empty}
    order by s."lastSeenAt" desc, s."id" desc limit 200`;

/**
 * The sessions of /admin. They have a table, a cookie and a connection of their own, so a token of /app
 * finds nothing here, and one of /admin nothing there. The token changes only after a new proof.
 */
export function createStaffSessions(platform: Pick<Platform, 'withPlatform'>) {
  type Found = StaffSession & { status: string; live: boolean; quiet: boolean };

  /** Who has this token, read fresh from the database. null: nobody is signed in. */
  async function open(token: string | undefined): Promise<StaffSession | null> {
    if (!isToken(token)) return null;
    return platform.withPlatform(SYSTEM, async (scope) => {
      const { tx } = scope;
      const [found] = await tx.$queryRaw<Found[]>`
        select s."id"::text as "sessionId", p."id"::text as "staffId", p."name", p."role"::text,
          p."isEmergency", p."status"::text, ${IS_LIVE} as live,
          s."lastSeenAt" < ${ago(SEEN_SECONDS)} as quiet,
          s."provedAt" > ${ago(ADMIN_PROOF_SECONDS)} as "provedNow"
        from "PlatformSession" s join "PlatformStaff" p on p."id" = s."staffId"
        where s."tokenHash" = ${hashToken(token)}`;
      if (!found?.live) return null;
      const { sessionId, staffId, name, role, isEmergency, provedNow } = found;
      if (found.status !== 'active') {
        await endStaffSessions(scope, staffId, 'account_closed');
        return null;
      }
      if (found.quiet) {
        await tx.$queryRaw`
          update "PlatformSession" set "lastSeenAt" = clock_timestamp()
          where "id" = ${sessionId}::uuid`;
      }
      return Object.freeze({ sessionId, staffId, name, role, isEmergency, provedNow });
    });
  }

  async function signOut(token: string | undefined): Promise<void> {
    const staff = await open(token);
    if (!staff) return;
    const { staffId, sessionId } = staff;
    await platform.withPlatform({ type: 'support', id: staffId }, (scope) =>
      endStaffSessions(scope, staffId, 'sign_out', { only: sessionId }),
    );
  }

  /** After a new proof: a new token, and the older one is worth nothing from now on. */
  async function renew(token: string | undefined): Promise<string | null> {
    const staff = await open(token);
    if (!staff) return null;
    const next = newToken();
    const actor: Actor = { type: 'support', id: staff.staffId };
    return platform.withPlatform(actor, async ({ tx }) => {
      const { count } = await tx.platformSession.updateMany({
        where: { id: staff.sessionId, tokenHash: hashToken(token!), endedAt: null },
        data: { tokenHash: hashToken(next) },
      });
      return count === 1 ? next : null;
    });
  }

  return { open, signOut, renew };
}
export type StaffSessions = ReturnType<typeof createStaffSessions>;
