import { hashToken, isToken, newToken } from '@/lib/accounts/token';
import { Prisma, type PlatformStepPurpose } from '@/lib/db';
import type { Tx } from './tools';

// As src/lib/security/steps.ts, for our own people: something that one browser has begun and must
// finish soon, once. It is no session.

const MINUTE = 60;
export const STEP_SECONDS: Record<PlatformStepPurpose, number> = {
  passkey_sign_in: 5 * MINUTE,
  passkey_add: 5 * MINUTE,
  prove_again: 5 * MINUTE,
  second_factor: 10 * MINUTE,
  /** The link for a new colleague. It ends when the setup is complete, and at a newer link. */
  setup: 24 * 60 * MINUTE,
};
export const STEP_ATTEMPTS = 5;

export type Step = {
  id: string;
  staffId: string | null;
  challenge: string | null;
  attempts: number;
};

/** Returns the value for the cookie or the link. The database keeps only its hash. */
export async function createStep(
  tx: Tx,
  input: {
    purpose: PlatformStepPurpose;
    staffId?: string;
    challenge?: string;
  },
): Promise<string> {
  const token = newToken();
  const { purpose, staffId = null, challenge = null } = input;
  await tx.$queryRaw`
    insert into "PlatformStep" ("tokenHash", "purpose", "staffId", "challenge", "expiresAt")
    values (${hashToken(token)}, ${purpose}::"PlatformStepPurpose", ${staffId}::uuid, ${challenge},
      clock_timestamp() + make_interval(secs => ${STEP_SECONDS[purpose]}::int))`;
  return token;
}

const isOpen = (token: string, purpose: PlatformStepPurpose) => Prisma.sql`
  "tokenHash" = ${hashToken(token)} and "purpose" = ${purpose}::"PlatformStepPurpose"
  and "endedAt" is null and "expiresAt" > clock_timestamp()
  and "attempts" < ${STEP_ATTEMPTS}::int`;
const COLUMNS = Prisma.sql`"id"::text, "staffId"::text, "challenge", "attempts"`;

export async function findStep(
  tx: Tx,
  token: string | undefined,
  purpose: PlatformStepPurpose,
): Promise<Step | null> {
  if (!isToken(token)) return null;
  const [row] = await tx.$queryRaw<Step[]>`
    select ${COLUMNS} from "PlatformStep" where ${isOpen(token, purpose)}`;
  return row ?? null;
}

/** Counts one attempt before anything is compared. The row stays locked until the end. */
export async function countAttempt(
  tx: Tx,
  token: string | undefined,
  purpose: PlatformStepPurpose,
): Promise<Step | null> {
  if (!isToken(token)) return null;
  const [row] = await tx.$queryRaw<Step[]>`
    update "PlatformStep" set "attempts" = "attempts" + 1 where ${isOpen(token, purpose)}
    returning ${COLUMNS}`;
  return row ?? null;
}

/** Ends the step. null: it had ended already, so somebody else was faster. */
export async function takeStep(
  tx: Tx,
  token: string | undefined,
  purpose: PlatformStepPurpose,
): Promise<Step | null> {
  if (!isToken(token)) return null;
  const [row] = await tx.$queryRaw<Step[]>`
    update "PlatformStep" set "endedAt" = clock_timestamp() where ${isOpen(token, purpose)}
    returning ${COLUMNS}`;
  return row ?? null;
}

/** For a step whose last attempt was counted just now. False: it had ended already. */
export const endStep = async (tx: Tx, id: string): Promise<boolean> =>
  (
    await tx.$queryRaw<unknown[]>`
      update "PlatformStep" set "endedAt" = clock_timestamp()
      where "id" = ${id}::uuid and "endedAt" is null returning 1 as one`
  ).length > 0;

/**
 * Everything that this person has begun anywhere, and an open setup link. Whatever began with an
 * older way to sign in stops when that way changes. After lockStaff().
 */
export const endBegun = (tx: Tx, staffId: string) =>
  tx.$queryRaw`
    update "PlatformStep" set "endedAt" = clock_timestamp()
    where "staffId" = ${staffId}::uuid and "endedAt" is null`;
