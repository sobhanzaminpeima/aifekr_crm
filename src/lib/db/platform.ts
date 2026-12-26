import { AsyncLocalStorage } from 'node:async_hooks';
import { z } from 'zod';
import { createClient } from './client';
import { tenantClient, type Actor, type TenantScope } from './database';
import type { Prisma, PrismaClient } from './generated/client';
import type {
  BusinessStatus,
  Region,
  SubscriptionStatus,
  SupportScope,
  UserStatus,
} from './generated/enums';

/** What /admin works with. crm_platform has no right on anything that a business wrote or keeps. */
const TABLES = [
  'announcement',
  'announcementRead',
  'business',
  'businessMove',
  'businessNote',
  'businessCopy',
  'careJourney',
  'careTouch',
  'coupon',
  'mailing',
  'mailingItem',
  'partnerFile',
  'partnerMessage',
  'partnerThread',
  'platformBrief',
  'referral',
  'reseller',
  'resellerBrand',
  'resellerEntry',
  'resellerInvoice',
  'resellerMember',
  'resellerPayment',
  'resellerTerms',
  'businessSignal',
  'creditDispute',
  'erasureRequest',
  'operationError',
  'operationIncident',
  'operationReport',
  'featureFlag',
  'featureFlagChoice',
  'massAction',
  'massActionItem',
  'moduleSwitch',
  'plan',
  'planLimit',
  'planModule',
  'planPrice',
  'platformInvoice',
  'platformPayment',
  'platformAlert',
  'platformApproval',
  'platformAuditLog',
  'platformAuthenticator',
  'platformDataKey',
  'platformDevice',
  'platformPasskey',
  'platformRateCount',
  'platformRecoveryCode',
  'platformSession',
  'platformSetting',
  'platformStaff',
  'platformStep',
  'publicHoliday',
  'saleItem',
  'subscription',
  'subscriptionEvent',
  'subscriptionLimit',
  'supportAccess',
  'supportLog',
  'walletEntry',
] as const;
export type PlatformClient = Pick<
  Prisma.TransactionClient,
  (typeof TABLES)[number] | '$queryRaw' | '$executeRaw'
>;
/** What changes for one business. `auditLog`: only createMany(), the platform cannot read that log. */
export type BusinessClient = Pick<
  Prisma.TransactionClient,
  | 'business'
  | 'businessMove'
  | 'careTouch'
  | 'businessNote'
  | 'creditDispute'
  | 'erasureRequest'
  | 'featureFlagChoice'
  | 'moduleSwitch'
  | 'platformInvoice'
  | 'platformPayment'
  | 'subscription'
  | 'subscriptionEvent'
  | 'subscriptionLimit'
  | 'walletEntry'
> & { auditLog: Pick<Prisma.TransactionClient['auditLog'], 'createMany'> };

export type BusinessRow = {
  id: string;
  name: string;
  region: Region;
  industry: string | null;
  status: BusinessStatus;
  createdAt: Date;
  planId: string | null;
  planCode: string | null;
  subscriptionStatus: SubscriptionStatus | null;
  endsAt: Date | null;
  members: number;
  branches: number;
  lastSeenAt: Date | null;
};
export type BusinessSearch = {
  /** A part of the name, an id, a part of the name of an owner, or the number of an owner in E.164. */
  search?: string;
  status?: BusinessStatus;
  planId?: string;
  region?: Region;
  subscription?: 'trial' | 'active' | 'past_due' | 'ended';
  /** The last id of the page before. */
  before?: string;
  limit: number;
};
export type OwnerRow = { userId: string; name: string | null; phone: string; status: UserStatus };
export type AccountRow = {
  userId: string;
  name: string | null;
  status: UserStatus;
  createdAt: Date;
  businesses: number;
  owns: number;
  lastSeenAt: Date | null;
};
export type OperationCounts = {
  channelFailed: number;
  receiptsLate: number;
  agentRuns: number;
  agentFailed: number;
};
export type CostRow = { businessId: string; runs: number; cost: bigint; units: number };
export type AgentNumbers = {
  agent: string;
  runs: number;
  /** It gave an answer or a report. */
  helped: number;
  /** It gave the work to a person, or could not work. */
  handed: number;
  cost: bigint;
  /** Suggestions that waited for a yes, and those that got a no. */
  asked: number;
  refused: number;
};
export type OwnerAlert =
  | 'support_requested'
  | 'support_ended'
  | 'business_suspended'
  | 'business_closed'
  | 'business_opened'
  | 'erasure_approved'
  | 'plan_changed'
  | 'plan_paid'
  | 'plan_paid_twice'
  | 'plan_transfer_refused'
  | 'plan_refunded'
  | 'credit_dispute_decided'
  | 'move_asked'
  | 'gift_given';

export type ResellerNumbers = {
  id: string;
  balance: bigint;
  paying: number;
  businesses: number;
  percent: number | null;
};
export type PlatformScope = Readonly<{
  actor: Actor;
  tx: PlatformClient;
  /**
   * From here on this transaction may change the rows of this one business: status, plan, limits,
   * modules, flags and notes. Never more than one business in a transaction.
   */
  forBusiness: (businessId: string) => Promise<BusinessClient>;
  /** Somebody else is there who could decide as a second person. */
  secondPersonExists: () => Promise<boolean>;
  businesses: (search: BusinessSearch) => Promise<BusinessRow[]>;
  owners: (businessId: string) => Promise<OwnerRow[]>;
  /** Events that wait to be sent, over all businesses, and since when the oldest one is due. */
  waitingEvents: () => Promise<{ total: number; oldest: Date | null }>;
  /** Messages that were not sent, receipts that wait too long, and runs of agents of one day. */
  operationCounts: () => Promise<OperationCounts>;
  /** What the assistants cost each business in this time, and the units that it was charged. */
  costs: (from: Date, until: Date) => Promise<CostRow[]>;
  /** What the assistants of all businesses did since then. */
  agentNumbers: (from: Date) => Promise<AgentNumbers[]>;
  /** After forBusiness(): this money is there. The database alone makes a bill paid. */
  settle: (paymentId: string, receipt: string) => Promise<'paid' | 'excess' | 'already'>;
  /** After forBusiness() and a change of plan: what is above its limits can only be read. */
  fitPlan: () => Promise<void>;
  /** A person by the exact number in E.164. */
  account: (phone: string) => Promise<AccountRow | null>;
  /**
   * Closes or opens an account. A closed one loses all its sessions. False: it was so already. The
   * database refuses the last owner of an active business: see lastOwnerStays() in src/lib/staff.
   */
  setAccountStatus: (userId: string, status: UserStatus) => Promise<boolean>;
  /** For the person with this number, who is added when nobody has it. After forBusiness(). */
  createBusiness: (input: {
    phone: string;
    owner: string;
    name: string;
    region: Region;
    industry: string;
    branch: string;
  }) => Promise<{ userId: string; membershipId: string; branchId: string }>;
  /** Balance and paying businesses of every reseller. */
  resellers: () => Promise<ResellerNumbers[]>;
  /** The first owner of a reseller that we enter. "elsewhere": works for another one. */
  addPartner: (resellerId: string, phone: string, name: string) => Promise<'done' | 'elsewhere'>;
  /** False: somebody has decided already. */
  decideResellerPayment: (id: string, yes: boolean, reason: string | null) => Promise<boolean>;
  correctReseller: (input: {
    resellerId: string;
    amount: bigint;
    reason: string;
    key: string;
  }) => Promise<void>;
  /** null: nothing to write, or it is written already. */
  closeResellerMonth: (input: {
    resellerId: string;
    month: string;
    from: Date;
    until: Date;
  }) => Promise<string | null>;
  /** After forBusiness(): credits as a gift, within the limit of the setting care.rules. */
  giveCredit: (units: number, key: string) => Promise<void>;
  /** Returns how many owners were told. The database adds the name of the business to the data. */
  alertOwners: (
    businessId: string,
    kind: OwnerAlert,
    data: Record<string, string>,
  ) => Promise<number>;
  /** null: the business is not active, or a request of this person waits already. */
  requestSupport: (input: {
    businessId: string;
    scope: SupportScope;
    hours: number;
    reason: string;
  }) => Promise<string | null>;
  takeSupport: (accessId: string) => Promise<boolean>;
  endSupport: (accessId: string) => Promise<boolean>;
}>;

/** What an owner allowed, for one transaction. */
export type SupportVisit = Readonly<{
  /** As withTenant() gives it, but every table without allow_support() is closed. */
  scope: TenantScope;
  businessName: string;
  access: { id: string; scope: SupportScope; endsAt: Date };
}>;

const actorSchema = z.discriminatedUnion('type', [
  /** Somebody of the platform: the id of PlatformStaff. */
  z.object({ type: z.literal('support'), id: z.uuid() }),
  z.object({ type: z.enum(['user', 'system']), id: z.string().trim().min(1) }),
]);
const uuid = z.uuid({ error: 'must be a uuid' });

const STATEMENT_MS = 8_000;
const TRANSACTION_MS = 10_000;
const SERVER_TRANSACTION_MS = 15_000;

/** The connection of /admin and of the tools, with the role crm_platform. */
export function createPlatform(prisma: PrismaClient) {
  const running = new AsyncLocalStorage<{ open: boolean }>();

  async function inContext<T>(
    actor: Actor,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    if (running.getStore()?.open) {
      throw new Error('A platform transaction is already open. Pass its scope on instead.');
    }
    const state = { open: true };
    const staffId = actor.type === 'support' ? actor.id : '';
    try {
      return await running.run(state, () =>
        prisma.$transaction(
          async (tx) => {
            await tx.$queryRaw`select
              set_config('app.tenant_id', '', true),
              set_config('app.staff_id', ${staffId}, true),
              set_config('statement_timeout', ${String(STATEMENT_MS)}, true),
              set_config('transaction_timeout', ${String(SERVER_TRANSACTION_MS)}, true)`;
            return fn(tx);
          },
          { timeout: TRANSACTION_MS },
        ),
      );
    } finally {
      state.open = false;
    }
  }
  const setBusiness = (tx: Prisma.TransactionClient, businessId: string) =>
    tx.$queryRaw`select set_config('app.tenant_id', ${businessId}, true)`;

  function scopeOf(actor: Actor, tx: Prisma.TransactionClient): PlatformScope {
    let known: string | undefined;
    const client = {
      ...(Object.fromEntries(TABLES.map((name) => [name, tx[name]])) as unknown as PlatformClient),
      $queryRaw: tx.$queryRaw.bind(tx),
      $executeRaw: tx.$executeRaw.bind(tx),
    };
    return Object.freeze({
      actor,
      tx: Object.freeze(client),
      forBusiness: async (businessId: string) => {
        if (known && known !== businessId) {
          throw new Error('This transaction works for another business.');
        }
        known = uuid.parse(businessId);
        await setBusiness(tx, known);
        const { business, businessNote, featureFlagChoice, moduleSwitch } = tx;
        const { subscription, subscriptionLimit, auditLog, erasureRequest } = tx;
        const { creditDispute, platformInvoice, platformPayment, subscriptionEvent } = tx;
        const { businessMove, careTouch } = tx;
        return {
          business,
          businessMove,
          careTouch,
          erasureRequest,
          businessNote,
          featureFlagChoice,
          moduleSwitch,
          subscription,
          subscriptionLimit,
          subscriptionEvent,
          creditDispute,
          platformInvoice,
          platformPayment,
          walletEntry: tx.walletEntry,
          auditLog,
        };
      },
      secondPersonExists: async () => {
        const [row] = await tx.$queryRaw<{ yes: boolean }[]>`select second_person_exists() as yes`;
        return row!.yes;
      },
      businesses: ({
        search = '',
        status,
        planId,
        region,
        subscription,
        before,
        limit,
      }: BusinessSearch) =>
        tx.$queryRaw<BusinessRow[]>`
          select "id"::text, "name", "region"::text, "industry", "status"::text, "createdAt",
            "planId"::text, "planCode", "subscriptionStatus"::text, "endsAt", "members", "branches",
            "lastSeenAt"
          from platform_businesses(${search}, ${status ?? null}::"BusinessStatus",
            ${planId ?? null}::uuid, ${before ?? null}::uuid, ${limit}::int,
            ${region ?? null}::"Region", ${subscription ?? null}::"SubscriptionStatus")`,
      owners: (businessId: string) =>
        tx.$queryRaw<OwnerRow[]>`
          select "userId"::text, "name", "phone", "status"::text
          from business_owners(${businessId}::uuid)`,
      waitingEvents: async () => {
        const [row] = await tx.$queryRaw<{ total: bigint; oldest: Date | null }[]>`
          select "total", "oldest" from waiting_outbox_events()`;
        return { total: Number(row!.total), oldest: row!.oldest };
      },
      operationCounts: async () => {
        const [row] = await tx.$queryRaw<OperationCounts[]>`
          select "channelFailed", "receiptsLate", "agentRuns", "agentFailed" from operation_counts()`;
        return row!;
      },
      agentNumbers: (from) =>
        tx.$queryRaw<AgentNumbers[]>`
          select agent, runs, helped, handed, cost, asked, refused from platform_agents(${from})`,
      costs: (from, until) =>
        tx.$queryRaw<CostRow[]>`
          select "businessId"::text, "runs", "cost", "units" from platform_costs(${from}, ${until})`,
      settle: async (paymentId, receipt) => {
        const [row] = await tx.$queryRaw<{ what: 'paid' | 'excess' | 'already' }[]>`
          select billing_settle(${paymentId}::uuid, ${receipt}) as what`;
        return row!.what;
      },
      fitPlan: async () => {
        await tx.$queryRaw`select fit_plan()::text as done`;
      },
      account: async (phone: string) => {
        const [row] = await tx.$queryRaw<AccountRow[]>`
          select "userId"::text, "name", "status"::text, "createdAt", "businesses", "owns",
            "lastSeenAt" from platform_account(${phone})`;
        return row ?? null;
      },
      setAccountStatus: async (userId: string, status: UserStatus) => {
        const [row] = await tx.$queryRaw<{ changed: boolean }[]>`
          select set_account_status(${userId}::uuid, ${status}::"UserStatus") as changed`;
        return row!.changed;
      },
      createBusiness: async ({ phone, owner, name, region, industry, branch }) => {
        const [row] = await tx.$queryRaw<
          { userId: string; membershipId: string; branchId: string }[]
        >`
          select "userId"::text, "membershipId"::text, "branchId"::text
          from platform_create_business(
            ${phone}, ${owner}, ${name}, ${region}::"Region", ${industry}, ${branch})`;
        return row!;
      },
      resellers: () => tx.$queryRaw<ResellerNumbers[]>`
          select "id"::text, "balance", "paying", "businesses", "percent" from platform_resellers()`,
      addPartner: async (resellerId, phone, name) => {
        const [row] = await tx.$queryRaw<{ what: 'done' | 'elsewhere' }[]>`
          select platform_add_partner(${resellerId}::uuid, ${phone}, ${name}) as what`;
        return row!.what;
      },
      decideResellerPayment: async (id, yes, reason) => {
        const [row] = await tx.$queryRaw<{ done: boolean }[]>`
          select decide_reseller_payment(${id}::uuid, ${yes}, ${reason}) as done`;
        return row!.done;
      },
      correctReseller: async ({ resellerId, amount, reason, key }) => {
        await tx.$queryRaw`
          select correct_reseller(${resellerId}::uuid, ${amount}, ${reason}, ${key})::text as done`;
      },
      closeResellerMonth: async ({ resellerId, month, from, until }) => {
        const [row] = await tx.$queryRaw<{ id: string | null }[]>`
          select close_reseller_month(${resellerId}::uuid, ${month}, ${from}, ${until})::text as id`;
        return row!.id;
      },
      giveCredit: async (units, key) => {
        await tx.$queryRaw`select give_credit(${units}::int, ${key})::text as done`;
      },
      alertOwners: async (businessId, kind, data) => {
        const [row] = await tx.$queryRaw<{ told: number }[]>`
          select alert_owners(${businessId}::uuid, ${kind}, ${JSON.stringify(data)}::jsonb) as told`;
        return row!.told;
      },
      requestSupport: async ({ businessId, scope, hours, reason }) => {
        const [row] = await tx.$queryRaw<{ id: string | null }[]>`
          select request_support(${businessId}::uuid, ${scope}::"SupportScope", ${hours}::int,
            ${reason})::text as id`;
        return row!.id;
      },
      takeSupport: async (accessId: string) => {
        const [row] = await tx.$queryRaw<{ taken: boolean }[]>`
          select take_support(${accessId}::uuid) as taken`;
        return row!.taken;
      },
      endSupport: async (accessId: string) => {
        const [row] = await tx.$queryRaw<{ ended: boolean }[]>`
          select end_support(${accessId}::uuid) as ended`;
        return row!.ended;
      },
    } satisfies PlatformScope);
  }

  return {
    /** One transaction for the platform. `support`: a person of PlatformStaff, by id. */
    async withPlatform<T>(actor: Actor, fn: (scope: PlatformScope) => Promise<T>): Promise<T> {
      const known = Object.freeze(actorSchema.parse(actor));
      return inContext(known, (tx) => fn(scopeOf(known, tx)));
    },

    /**
     * Looks into one business, as far and as long as its owner allows. The visit is written into the
     * log that the owner reads, in the same transaction; without that line the database shows nothing.
     * null: there is no such permission, it is over, or it is of somebody else.
     */
    async withSupport<T>(
      visit: { staffId: string; sessionId: string; accessId: string; what: string },
      fn: (visit: SupportVisit) => Promise<T>,
    ): Promise<T | null> {
      const { staffId, sessionId, accessId, what } = visit;
      if (!z.uuid().safeParse(accessId).success) return null;
      const actor: Actor = Object.freeze({ type: 'support', id: uuid.parse(staffId) });
      return inContext(actor, async (tx) => {
        const [row] = await tx.$queryRaw<
          { businessId: string; businessName: string; scope: SupportScope; endsAt: Date }[]
        >`
          select "businessId"::text, "businessName", "scope"::text, "endsAt"
          from enter_support(${accessId}::uuid, ${sessionId}::uuid, ${what})`;
        if (!row) return null;
        await setBusiness(tx, row.businessId);
        return fn(
          Object.freeze({
            scope: Object.freeze({
              businessId: row.businessId,
              actor,
              tx: tenantClient(tx),
            }),
            businessName: row.businessName,
            access: { id: accessId, scope: row.scope, endsAt: row.endsAt },
          }),
        );
      });
    },

    /** Ids come only from the database. */
    async newId(): Promise<string> {
      const [row] = await prisma.$queryRaw<{ id: string }[]>`select uuidv7()::text as id`;
      return row!.id;
    },

    async ping(): Promise<void> {
      await prisma.$queryRaw`select 1 as one`;
    },

    close: () => prisma.$disconnect(),
  };
}
export type Platform = ReturnType<typeof createPlatform>;

/** For the tools and the tests. /admin uses platformDatabase(). */
export const openPlatform = (url: string, poolSize = 2): Platform =>
  createPlatform(createClient(url, poolSize));
