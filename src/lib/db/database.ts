import { AsyncLocalStorage } from 'node:async_hooks';
import { z } from 'zod';
import type { ActorType, PhoneChangeStatus } from './generated/enums';
import { Prisma, type PrismaClient } from './generated/client';

/** Who acts. The audit log records it with every write. */
export type Actor = { type: ActorType; id: string };
export type TenantContext = { businessId: string; actor: Actor };

/** The tables of the sign-in. They belong to no business: only withAccounts() reaches them. */
const SIGN_IN_TABLES = [
  'session',
  'sessionToken',
  'signInCode',
  'rateCount',
  'securityStep',
  'platformDataKey',
] as const;
/** What belongs to one person. Only actAs() of withAccounts() reaches it, for that one person. */
const PERSON_TABLES = [
  'userPassword',
  'authenticator',
  'recoveryCode',
  'passkey',
  'userDevice',
  'alert',
  'phoneChange',
] as const;
type PersonTable = (typeof PERSON_TABLES)[number];
/** Our own people and work, see ./platform.ts. crm_app has no right on any of them. */
const PLATFORM_TABLES = [
  'businessNote',
  'massAction',
  'massActionItem',
  'platformAlert',
  'platformApproval',
  'platformAuthenticator',
  'platformDevice',
  'platformPasskey',
  'platformRateCount',
  'platformRecoveryCode',
  'platformSession',
  'platformStaff',
  'platformStep',
  'operationReport',
  'operationIncident',
  'operationError',
  'coupon',
  'mailing',
  'mailingItem',
  'partnerSession',
  'platformBrief',
  'reseller',
  'resellerBrand',
  'resellerEntry',
  'resellerInvoice',
  'resellerMember',
  'resellerPayment',
  'resellerTerms',
] as const;
const HIDDEN: readonly string[] = [...SIGN_IN_TABLES, ...PERSON_TABLES, ...PLATFORM_TABLES];

/**
 * Cannot connect, start another transaction or run SQL that is put together from text, and has no
 * tables of the sign-in or of a person. For raw SQL and relations the database refuses those as well.
 */
export type TenantClient = Omit<
  Prisma.TransactionClient,
  | '$transaction'
  | '$queryRawUnsafe'
  | '$executeRawUnsafe'
  | (typeof SIGN_IN_TABLES)[number]
  | PersonTable
  | (typeof PLATFORM_TABLES)[number]
>;

const nameInClient = (model: string) => model[0]!.toLowerCase() + model.slice(1);
const TENANT_TABLES = Object.values(Prisma.ModelName)
  .map(nameInClient)
  .filter((name) => !HIDDEN.includes(name));

/** Holds only what the type shows, so that a cast finds nothing more. */
export function tenantClient(tx: Prisma.TransactionClient): TenantClient {
  const tables = TENANT_TABLES.map((name) => [name, tx[name as keyof typeof tx]]);
  const client = {
    ...(Object.fromEntries(tables) as TenantClient),
    $queryRaw: tx.$queryRaw.bind(tx),
    $executeRaw: tx.$executeRaw.bind(tx),
  };
  return Object.freeze(client);
}
export type TenantScope = Readonly<TenantContext & { tx: TenantClient }>;

/** Which outbox topics to look at. Empty: all. */
export type TopicFilter = { only?: string[]; except?: string[] };
export type EventRef = { eventId: string; businessId: string };

/** Before a business is chosen, a person can only read their own memberships. */
export type UserClient = {
  membership: Pick<Prisma.TransactionClient['membership'], 'findMany' | 'findFirst' | 'count'>;
};

/**
 * For the sign-in, before anybody is known. It reaches only the tables of codes and sessions, which
 * belong to no business. Raw SQL is bound by the same rights of the role crm_app.
 */
export type AccountsClient = Pick<
  Prisma.TransactionClient,
  (typeof SIGN_IN_TABLES)[number] | 'platformAuditLog' | '$queryRaw'
>;
export type PublicClient = Pick<Prisma.TransactionClient, 'plan' | 'saleItem' | '$queryRaw'>;

export type AccountsScope = Readonly<{
  tx: AccountsClient;
  /** Finds the person with this number, or adds one. Only after the code was right. */
  userOfPhone: (phone: string) => Promise<{ id: string; isActive: boolean; isNew: boolean }>;
  /** Who has this number, without adding anybody. Tell the visitor nothing about the result. */
  userWithPhone: (phone: string) => Promise<{ id: string; isActive: boolean } | null>;
  /** Whose passkey this is. It proves nothing before the signature is checked. */
  userWithPasskey: (credentialId: string) => Promise<string | null>;
  /** From here on this transaction may read the row and the memberships of this one person. */
  readAs: (userId: string) => Promise<OwnClient>;
  /**
   * The same, with everything that belongs to this person: password, passkeys, devices, alerts. Call
   * it only when it is known who is there, or to check a proof. One transaction serves one person.
   */
  actAs: (userId: string) => Promise<PersonClient>;
  /**
   * Gives the person the number that has waited long enough. null: it does not wait, or not yet.
   * Audit, alert and the end of the sessions belong into the same transaction.
   */
  applyPhoneChange: (changeId: string) => Promise<PhoneChangeStatus | null>;
  /**
   * After actAs(), in the transaction that began a change of the number: tells the other owners of all
   * businesses of this person. `phone`: the masked number of now.
   */
  alertCoOwners: (phone: string) => Promise<void>;
}>;
/** What a person can read before a business is chosen: only what is the own. */
export type OwnClient = UserClient & {
  user: Pick<Prisma.TransactionClient['user'], 'findUnique'>;
  /** Of active memberships only. */
  business: Pick<Prisma.TransactionClient['business'], 'findMany'>;
};
export type PersonClient = Omit<OwnClient, 'user'> &
  Pick<Prisma.TransactionClient, PersonTable> & {
    /** Only the name can change here. The database refuses every other column. */
    user: Pick<Prisma.TransactionClient['user'], 'findUnique' | 'update'>;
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

/** For one piece of work that an owner waits for, such as putting back a list of 50,000 customers. */
const LONG_MS = 120_000;

export type Limits = { statementMs?: number };
/** `isLong` only where a person asked for something large that must happen at once or not at all. */
export type Need = { isLong?: boolean };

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
    { isLong = false }: Need = {},
  ): Promise<T> {
    // A second transaction inside the first could wait for ever for a free connection, and could
    // mix two businesses.
    if (running.getStore()?.open) {
      throw new Error('A database context is already open. Pass its scope on instead.');
    }
    const state = { open: true };
    const serverMs = SERVER_TRANSACTION_MS + (isLong ? LONG_MS : 0);
    try {
      return await running.run(state, () =>
        prisma.$transaction(
          async (tx) => {
            await tx.$queryRaw`select
              set_config('app.tenant_id', ${context.tenantId}, true),
              set_config('app.user_id', ${context.userId}, true),
              set_config('statement_timeout', ${String(isLong ? LONG_MS : statementMs)}, true),
              set_config('transaction_timeout', ${String(serverMs)}, true)`;
            return fn(tx);
          },
          { timeout: isLong ? LONG_MS : TRANSACTION_MS, maxWait: WAIT_FOR_CONNECTION_MS },
        ),
      );
    } finally {
      state.open = false;
    }
  }

  return {
    /** The only way to business data: one transaction that sees one business. */
    async withTenant<T>(
      ctx: TenantContext,
      fn: (scope: TenantScope) => Promise<T>,
      need?: Need,
    ): Promise<T> {
      const { businessId, actor } = contextSchema.parse(ctx);
      return inContext(
        { tenantId: businessId, userId: '' },
        (tx) =>
          fn(Object.freeze({ businessId, actor: Object.freeze(actor), tx: tenantClient(tx) })),
        need,
      );
    },

    /** For the time before a business is chosen. */
    async withUser<T>(userId: string, fn: (client: UserClient) => Promise<T>): Promise<T> {
      return inContext({ tenantId: '', userId: uuid.parse(userId) }, async (tx) => {
        await tx.$executeRaw`set transaction read only`;
        return fn({ membership: tx.membership });
      });
    },

    /** For the public pages: what we sell and what we promise. No business and no person. */
    async withPublic<T>(fn: (client: PublicClient) => Promise<T>): Promise<T> {
      return inContext({ tenantId: '', userId: '' }, async (tx) => {
        await tx.$executeRaw`set transaction read only`;
        const { plan, saleItem } = tx;
        return fn({ plan, saleItem, $queryRaw: tx.$queryRaw.bind(tx) });
      });
    },

    /** For src/lib/accounts: codes, limits and sessions. Sees no business data. */
    async withAccounts<T>(fn: (scope: AccountsScope) => Promise<T>): Promise<T> {
      return inContext({ tenantId: '', userId: '' }, (tx) => {
        let known: string | undefined;
        async function become(userId: string) {
          if (known && known !== userId) throw new Error('This transaction serves another person.');
          known = uuid.parse(userId);
          await tx.$queryRaw`select set_config('app.user_id', ${known}, true)`;
          const { user, membership, business } = tx;
          return { user, membership, business };
        }
        return fn({
          tx,
          userOfPhone: async (phone) => {
            const [row] = await tx.$queryRaw<{ id: string; status: string; isNew: boolean }[]>`
              select "userId"::text as id, "status"::text, "isNew" from sign_in_user(${phone})`;
            return { id: row!.id, isActive: row!.status === 'active', isNew: row!.isNew };
          },
          userWithPhone: async (phone) => {
            const [row] = await tx.$queryRaw<{ id: string; status: string }[]>`
              select "userId"::text as id, "status"::text from user_with_phone(${phone})`;
            return row ? { id: row.id, isActive: row.status === 'active' } : null;
          },
          userWithPasskey: async (credentialId) => {
            const [row] = await tx.$queryRaw<{ id: string | null }[]>`
              select user_with_passkey(${credentialId})::text as id`;
            return row!.id;
          },
          readAs: become,
          actAs: async (userId) => {
            const own = await become(userId);
            const tables = PERSON_TABLES.map((name) => [name, tx[name]]);
            return { ...own, ...(Object.fromEntries(tables) as Pick<typeof tx, PersonTable>) };
          },
          applyPhoneChange: async (changeId) => {
            const [row] = await tx.$queryRaw<{ status: PhoneChangeStatus | null }[]>`
              select apply_phone_change(${changeId}::uuid)::text as status`;
            return row!.status;
          },
          alertCoOwners: async (phone) => {
            await tx.$queryRaw`select alert_co_owners(${phone}) as told`;
          },
        });
      });
    },

    /** For the public API: whose key this is, before any business is known. Null for a dead one. */
    async keyOf(hash: string) {
      const [row] = await prisma.$queryRaw<
        { keyId: string; businessId: string; userId: string }[]
      >`select "keyId"::text, "businessId"::text, "userId"::text from api_key_of(${hash})`;
      return row ?? null;
    },

    /** The invitations that wait for this person, newest first. Read them inside withTenant(). */
    invitationsOf(userId: string) {
      return prisma.$queryRaw<{ invitationId: string; businessId: string }[]>`
        select "invitationId"::text, "businessId"::text from invitations_of(${userId}::uuid)`;
    },

    /** For the worker: changes of a phone number whose time has come. See applyPhoneChange(). */
    duePhoneChanges(limit: number) {
      return prisma.$queryRaw<{ changeId: string; userId: string }[]>`
        select "changeId"::text, "userId"::text from due_phone_changes(${limit}::int)`;
    },

    /**
     * Gives due outbox events of all businesses to this worker for a limited time. Returns ids
     * only: read the event itself inside withTenant(). Businesses take turns.
     */
    claimOutboxEvents(limit: number, leaseSeconds: number, topics: TopicFilter = {}) {
      return prisma.$queryRaw<EventRef[]>`
        select "eventId"::text, "businessId"::text
        from claim_outbox_events(${limit}::int, ${leaseSeconds}::int,
          ${topics.only ?? null}::text[], ${topics.except ?? null}::text[])`;
    },

    /** The oldest dead events of all businesses, as ids, and how many there are in all. */
    async deadOutboxEvents(limit: number): Promise<{ total: number; events: EventRef[] }> {
      const rows = await prisma.$queryRaw<(EventRef & { total: bigint })[]>`
        select "eventId"::text, "businessId"::text, "total" from dead_outbox_events(${limit}::int)`;
      return {
        total: Number(rows[0]?.total ?? 0),
        events: rows.map(({ eventId, businessId }) => ({ eventId, businessId })),
      };
    },

    /** Removes one batch of events that were finished more than 7 days ago. Returns how many. */
    async deleteFinishedOutboxEvents(limit: number): Promise<number> {
      const [row] = await prisma.$queryRaw<{ count: number }[]>`
        select delete_finished_outbox_events(${limit}::int) as count`;
      return row!.count;
    },

    /** Removes one batch of idempotency keys that are no longer valid. Returns how many. */
    async deleteExpiredIdempotencyKeys(limit: number): Promise<number> {
      const [row] = await prisma.$queryRaw<{ count: number }[]>`
        select delete_expired_idempotency_keys(${limit}::int) as count`;
      return row!.count;
    },

    /** Removes one batch each of old codes, counters and sessions. Returns the largest number. */
    async deleteOldSignInRows(limit: number): Promise<number> {
      const [row] = await prisma.$queryRaw<{ count: number }[]>`
        select delete_old_sign_in_rows(${limit}::int) as count`;
      return row!.count;
    },

    /** Removes one batch each of old steps, changes of a number and alerts. The largest number. */
    async deleteOldSecurityRows(limit: number): Promise<number> {
      const [row] = await prisma.$queryRaw<{ count: number }[]>`
        select delete_old_security_rows(${limit}::int) as count`;
      return row!.count;
    },

    /** Removes one batch each of old steps, counters and sessions of /admin. The largest number. */
    async deleteOldPlatformRows(limit: number): Promise<number> {
      const [row] = await prisma.$queryRaw<{ count: number }[]>`
        select delete_old_platform_rows(${limit}::int) as count`;
      return row!.count;
    },

    /** The next businesses, in order of id, with a data key that another master key wrapped. */
    async businessesToRewrap(masterKeyId: string, after?: string): Promise<string[]> {
      const rows = await prisma.$queryRaw<{ id: string }[]>`
        select "businessId"::text as id
        from businesses_to_rewrap(${masterKeyId}, ${after ?? null}::uuid, 100)`;
      return rows.map((row) => row.id);
    },

    /** For the daily work of the worker: ids of the active businesses, in order, after one of them. */
    async activeBusinesses(after: string | undefined, limit: number): Promise<string[]> {
      const rows = await prisma.$queryRaw<{ id: string }[]>`
        select "businessId"::text as id from active_businesses(${after ?? null}::uuid, ${limit}::int)`;
      return rows.map((row) => row.id);
    },

    /** Counts an unexpected error. Both are names of our own code, never a text of the error. */
    async recordError(source: string, code: string): Promise<void> {
      await prisma.$queryRaw`select record_error(${source}, ${code})::text as done`;
    },

    /** Fails when the database does not answer. */
    async ping(): Promise<void> {
      await prisma.$queryRaw`select 1 as one`;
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
