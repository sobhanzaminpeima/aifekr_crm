import { AsyncLocalStorage } from 'node:async_hooks';
import { z } from 'zod';
import type { ActorType } from './generated/enums';
import { Prisma, type PrismaClient } from './generated/client';

/** Who acts. The audit log records it with every write. */
export type Actor = { type: ActorType; id: string };
export type TenantContext = { businessId: string; actor: Actor };

/** Cannot connect, start another transaction or run SQL that is put together from text. */
export type TenantClient = Omit<
  Prisma.TransactionClient,
  '$transaction' | '$queryRawUnsafe' | '$executeRawUnsafe'
>;
export type TenantScope = Readonly<TenantContext & { tx: TenantClient }>;

/** Before a business is chosen, a person can only read their own memberships. */
export type UserClient = {
  membership: Pick<Prisma.TransactionClient['membership'], 'findMany' | 'findFirst' | 'count'>;
};

const uuid = z.uuid({ error: 'must be a uuid' });
const contextSchema = z.object({
  businessId: uuid,
  actor: z.object({
    type: z.enum(['user', 'agent', 'system', 'support']),
    id: z.string().trim().min(1),
  }),
});

// Three limits, the shortest first: one statement, the transaction in Prisma, and the transaction
// in PostgreSQL, which also ends it when this process hangs.
const STATEMENT_MS = 8_000;
const TRANSACTION_MS = 10_000;
const SERVER_TRANSACTION_MS = 15_000;
const WAIT_FOR_CONNECTION_MS = 5_000;

export type Limits = { statementMs?: number };

export function createDatabase(prisma: PrismaClient, limits: Limits = {}) {
  const statementMs = limits.statementMs ?? STATEMENT_MS;
  const running = new AsyncLocalStorage<{ open: boolean }>();

  /**
   * Every setting is local to the transaction (`true`) and ends with it, also after an error.
   * So a connection goes back to the pool without a context. This is also right behind a pooler in
   * transaction mode, which keeps one server connection for a transaction and no longer.
   */
  async function inContext<T>(
    context: { tenantId: string; userId: string },
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    // A second transaction inside the first could wait for ever for a free connection, and could
    // mix two businesses.
    if (running.getStore()?.open) {
      throw new Error('A database context is already open. Pass its scope on instead.');
    }
    const state = { open: true };
    try {
      return await running.run(state, () =>
        prisma.$transaction(
          async (tx) => {
            await tx.$queryRaw`select
              set_config('app.tenant_id', ${context.tenantId}, true),
              set_config('app.user_id', ${context.userId}, true),
              set_config('statement_timeout', ${String(statementMs)}, true),
              set_config('transaction_timeout', ${String(SERVER_TRANSACTION_MS)}, true)`;
            return fn(tx);
          },
          { timeout: TRANSACTION_MS, maxWait: WAIT_FOR_CONNECTION_MS },
        ),
      );
    } finally {
      state.open = false;
    }
  }

  return {
    /** The only way to business data: one transaction that sees one business. */
    async withTenant<T>(ctx: TenantContext, fn: (scope: TenantScope) => Promise<T>): Promise<T> {
      const { businessId, actor } = contextSchema.parse(ctx);
      return inContext({ tenantId: businessId, userId: '' }, (tx) =>
        fn(Object.freeze({ businessId, actor: Object.freeze(actor), tx })),
      );
    },

    /** For the time before a business is chosen. */
    async withUser<T>(userId: string, fn: (client: UserClient) => Promise<T>): Promise<T> {
      return inContext({ tenantId: '', userId: uuid.parse(userId) }, async (tx) => {
        await tx.$executeRaw`set transaction read only`;
        return fn({ membership: tx.membership });
      });
    },

    /**
     * Gives due outbox events of all businesses to this worker for a limited time. Returns ids
     * only: read the event itself inside withTenant().
     */
    claimOutboxEvents(limit: number, leaseSeconds: number) {
      return prisma.$queryRaw<{ eventId: string; businessId: string }[]>`
        select "eventId"::text, "businessId"::text
        from claim_outbox_events(${limit}::int, ${leaseSeconds}::int)`;
    },

    /** Ids come only from the database. Needed when the id of a new business is its own context. */
    async newId(): Promise<string> {
      const [row] = await prisma.$queryRaw<{ id: string }[]>`select uuidv7()::text as id`;
      return row!.id;
    },

    close: () => prisma.$disconnect(),
  };
}

export type Database = ReturnType<typeof createDatabase>;
