import { database, type Database } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { countAll, LIMITS } from './limits';
import { hashToken } from './token';

/** Work that costs a lot, for each person and hour. Generous for people, small for a program. */
export const HEAVY = {
  export: 10,
  paper: 200,
  import: 30,
  fetch: 30,
  backup: 10,
  feedback: 20,
  /** Codes of coupons and recommendations, so that nobody finds one by trying. */
  code: 30,
} as const;

/** Throws "limit.reached". Call it before the work and outside its transaction, so that it counts. */
export async function spend(
  userId: string,
  work: keyof typeof HEAVY,
  db: Pick<Database, 'withAccounts'> = database(),
): Promise<void> {
  const { waitSeconds } = await db.withAccounts(({ tx }) =>
    countAll(tx, [{ name: 'number', key: hashToken(`heavy:${work}:${userId}`) }], {
      ...LIMITS,
      number: { max: HEAVY[work], seconds: 60 * 60 },
    }),
  );
  if (waitSeconds > 0) throw new AppError('limit.reached');
}
