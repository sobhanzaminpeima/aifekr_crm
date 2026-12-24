import type { AccountsScope, StepPurpose } from '@/lib/db';
import { Prisma } from '@/lib/db';
import { hashToken, isToken, newToken } from '@/lib/accounts/token';

// A step is something that one browser has begun and must finish soon, once. It is no session: it
// opens only the page that ends it.

const MINUTE = 60;
export const STEP_SECONDS: Record<StepPurpose, number> = {
  passkey_sign_in: 5 * MINUTE,
  passkey_add: 5 * MINUTE,
  prove_again: 5 * MINUTE,
  second_factor: 10 * MINUTE,
  recovery: 15 * MINUTE,
};
export const STEP_ATTEMPTS = 5;

type Tx = AccountsScope['tx'];
export type Step = {
  id: string;
  userId: string | null;
  challenge: string | null;
  attempts: number;
};

/** Returns the value for the cookie. The database keeps only its hash. */
export async function createStep(
  tx: Tx,
  input: { purpose: StepPurpose; userId?: string; challenge?: string },
): Promise<string> {
  const token = newToken();
  const { purpose, userId = null, challenge = null } = input;
  await tx.$queryRaw`
    insert into "SecurityStep" ("tokenHash", "purpose", "userId", "challenge", "expiresAt")
    values (${hashToken(token)}, ${purpose}::"StepPurpose", ${userId}::uuid, ${challenge},
      clock_timestamp() + make_interval(secs => ${STEP_SECONDS[purpose]}::int))`;
  return token;
}

const isOpen = (token: string, purpose: StepPurpose) => Prisma.sql`
  "tokenHash" = ${hashToken(token)} and "purpose" = ${purpose}::"StepPurpose"
  and "endedAt" is null and "expiresAt" > clock_timestamp()
  and "attempts" < ${STEP_ATTEMPTS}::int`;
const COLUMNS = Prisma.sql`"id"::text, "userId"::text, "challenge", "attempts"`;

export async function findStep(
  tx: Tx,
  token: string | undefined,
  purpose: StepPurpose,
): Promise<Step | null> {
  if (!isToken(token)) return null;
  const [row] = await tx.$queryRaw<Step[]>`
    select ${COLUMNS} from "SecurityStep" where ${isOpen(token, purpose)}`;
  return row ?? null;
}

/**
 * Counts one attempt before anything is compared. The row stays locked until the end of the
 * transaction, so requests at the same moment come one after the other.
 */
export async function countAttempt(
  tx: Tx,
  token: string | undefined,
  purpose: StepPurpose,
): Promise<Step | null> {
  if (!isToken(token)) return null;
  const [row] = await tx.$queryRaw<Step[]>`
    update "SecurityStep" set "attempts" = "attempts" + 1 where ${isOpen(token, purpose)}
    returning ${COLUMNS}`;
  return row ?? null;
}

/** Ends the step. null: it had ended already, so somebody else was faster. */
export async function takeStep(
  tx: Tx,
  token: string | undefined,
  purpose: StepPurpose,
): Promise<Step | null> {
  if (!isToken(token)) return null;
  const [row] = await tx.$queryRaw<Step[]>`
    update "SecurityStep" set "endedAt" = clock_timestamp() where ${isOpen(token, purpose)}
    returning ${COLUMNS}`;
  return row ?? null;
}

/** For a step whose last attempt was counted just now. */
export const endStep = (tx: Tx, id: string) =>
  tx.$queryRaw<{ id: string }[]>`
    update "SecurityStep" set "endedAt" = clock_timestamp()
    where "id" = ${id}::uuid and "endedAt" is null returning "id"::text`;
