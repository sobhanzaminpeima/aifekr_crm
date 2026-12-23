import { z } from 'zod';
import type { Actor } from './database';
import { createClient } from './client';
import type { Prisma } from './generated/client';

/** What the role crm_platform may touch. It cannot read data of customers. */
export type PlatformScope = Readonly<{
  actor: Actor;
  tx: Pick<
    Prisma.TransactionClient,
    'publicHoliday' | 'platformAuditLog' | 'plan' | 'planPrice' | 'planLimit' | 'planModule'
  >;
}>;

const actorSchema = z.object({
  type: z.enum(['user', 'system']),
  id: z.string().trim().min(1),
});

/** For the super admin and the tools. Needs the address of crm_platform, which the application lacks. */
export function openPlatform(url: string) {
  const prisma = createClient(url, 2);
  return {
    withPlatform: <T>(actor: Actor, fn: (scope: PlatformScope) => Promise<T>): Promise<T> => {
      const known = Object.freeze(actorSchema.parse(actor));
      return prisma.$transaction(async (tx) => fn(Object.freeze({ actor: known, tx })));
    },
    close: () => prisma.$disconnect(),
  };
}
