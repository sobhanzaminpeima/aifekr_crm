import type { Prisma } from './generated/client';

/** Use the same clock as SQL defaults and price cutoffs, even when the app runs on another host. */
export async function databaseNow(tx: Pick<Prisma.TransactionClient, '$queryRaw'>): Promise<Date> {
  const [clock] = await tx.$queryRaw<{ now: Date }[]>`
    select date_trunc('milliseconds', clock_timestamp()) as "now"`;
  return clock!.now;
}
