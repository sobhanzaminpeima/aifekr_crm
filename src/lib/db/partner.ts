import { AsyncLocalStorage } from 'node:async_hooks';
import type { Prisma, PrismaClient } from './generated/client';
import { createClient } from './client';
import type { SubscriptionStatus } from './generated/enums';

/** What /partner works with. The policies show the rows of the reseller of this session, and no others. */
const TABLES = [
  'mailing',
  'mailingItem',
  'partnerFile',
  'partnerMessage',
  'partnerThread',
  'plan',
  'resellerBrand',
  'resellerEntry',
  'resellerInvoice',
  'resellerMember',
  'resellerPayment',
  'resellerTerms',
  'saleItem',
] as const;
type Table = (typeof TABLES)[number];
export type PartnerClient = Pick<Prisma.TransactionClient, Table | '$queryRaw'>;

export const PARTNER_ROLES = ['owner', 'sales', 'finance', 'support'] as const;
export type PartnerRole = (typeof PARTNER_ROLES)[number];
export type PartnerPerson = Readonly<{
  memberId: string;
  resellerId: string;
  userId: string;
  role: PartnerRole;
  name: string;
}>;
export type PartnerHouse = Readonly<{
  id: string;
  name: string;
  region: 'iran' | 'international';
  status: 'applied' | 'active' | 'stopped' | 'ended';
  level: string;
  stage: 'good' | 'late' | 'blocked' | 'released';
  stageAt: Date;
  createdAt: Date;
}>;
export type PartnerBusiness = {
  id: string;
  name: string;
  industry: string | null;
  status: string;
  createdAt: Date;
  planFa: string | null;
  planEn: string | null;
  planPriceId: string | null;
  nextPriceId: string | null;
  subscription: SubscriptionStatus | null;
  endsAt: Date | null;
  cancelledAt: Date | null;
  graceUntil: Date | null;
  trialUsedAt: Date | null;
  discount: number | null;
  members: number;
  lastSeenAt: Date | null;
  health: unknown;
};
/** Why a sale did not happen. The database decides. */
export type Sold =
  'done' | 'terms' | 'status' | 'blocked' | 'price' | 'period' | 'later' | 'ahead' | 'limit';

export type PartnerScope = Readonly<{
  me: PartnerPerson;
  house: PartnerHouse;
  tx: PartnerClient;
  account: () => Promise<{
    /** Below zero: this reseller owes us. */
    balance: bigint;
    paying: number;
    /** Of the next sale. null: there are no terms yet. */
    percent: number | null;
    businesses: number;
  }>;
  businesses: (find: {
    id?: string;
    search?: string;
    before?: string;
    limit: number;
  }) => Promise<PartnerBusiness[]>;
  createBusiness: (input: {
    id: string;
    phone: string;
    owner: string;
    name: string;
    industry: string;
    branch: string;
  }) => Promise<boolean>;
  sell: (input: {
    businessId: string;
    priceId: string;
    end: Date;
    /** The same key sells once. */
    key: string;
  }) => Promise<Sold>;
  /** Bought credits or work of ours for a business. The same key sells once. */
  sellItem: (input: { businessId: string; itemId: string; key: string }) => Promise<Sold>;
  next: (businessId: string, priceId: string | null, stop: boolean) => Promise<boolean>;
  refund: (businessId: string) => Promise<bigint | null>;
  trial: (businessId: string, planId: string) => Promise<Date | null>;
  agree: (termsId: string) => Promise<boolean>;
  staff: (input: {
    memberId: string | null;
    phone: string | null;
    name: string;
    role: PartnerRole;
    active: boolean;
  }) => Promise<'done' | 'denied' | 'elsewhere'>;
  /** Writes to the log of the platform. The person comes from the session. */
  log: (action: string, after?: Prisma.InputJsonObject) => Promise<void>;
}>;

export function createPartnerDatabase(prisma: PrismaClient) {
  const running = new AsyncLocalStorage<{ open: boolean }>();
  async function inContext<T>(
    hash: string,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    if (running.getStore()?.open) throw new Error('A transaction of a partner is already open.');
    const state = { open: true };
    try {
      return await running.run(state, () =>
        prisma.$transaction(
          async (tx) => {
            await tx.$queryRaw`select set_config('app.partner_token', ${hash}, true),
              set_config('app.tenant_id', '', true), set_config('statement_timeout', '8000', true),
              set_config('transaction_timeout', '15000', true)`;
            return fn(tx);
          },
          { timeout: 10_000 },
        ),
      );
    } finally {
      state.open = false;
    }
  }

  function scopeOf(tx: Prisma.TransactionClient, me: PartnerPerson, house: PartnerHouse) {
    const client = {
      ...(Object.fromEntries(TABLES.map((name) => [name, tx[name]])) as Pick<typeof tx, Table>),
      $queryRaw: tx.$queryRaw.bind(tx),
    };
    return Object.freeze({
      me,
      house,
      tx: Object.freeze(client),
      account: async () => {
        const [row] = await tx.$queryRaw<
          { balance: bigint; paying: number; percent: number | null; businesses: number }[]
        >`select * from partner_account()`;
        return row!;
      },
      businesses: ({ id, search, before, limit }) =>
        tx.$queryRaw<PartnerBusiness[]>`
          select b.*, b."id"::text, b."planPriceId"::text, b."nextPriceId"::text
          from partner_businesses(${id ?? null}::uuid, ${search ?? ''}, ${before ?? null}::uuid,
            ${limit}::int) b`,
      createBusiness: async ({ id, phone, owner, name, industry, branch }) => {
        const [row] = await tx.$queryRaw<{ made: string | null }[]>`
          select partner_create_business(${id}::uuid, ${phone}, ${owner}, ${name}, ${industry},
            ${branch})::text as made`;
        return !!row!.made;
      },
      sell: async ({ businessId, priceId, end, key }) => {
        const [row] = await tx.$queryRaw<{ what: Sold }[]>`
          select partner_sell(${businessId}::uuid, ${priceId}::uuid, ${end}, ${key}) as what`;
        return row!.what;
      },
      sellItem: async ({ businessId, itemId, key }) => {
        const [row] = await tx.$queryRaw<{ what: Sold }[]>`
          select partner_item(${businessId}::uuid, ${itemId}::uuid, ${key}) as what`;
        return row!.what;
      },
      next: async (businessId, priceId, stop) => {
        const [row] = await tx.$queryRaw<{ done: boolean }[]>`
          select partner_next(${businessId}::uuid, ${priceId}::uuid, ${stop}) as done`;
        return row!.done;
      },
      refund: async (businessId) => {
        const [row] = await tx.$queryRaw<{ amount: bigint | null }[]>`
          select partner_refund(${businessId}::uuid) as amount`;
        return row!.amount;
      },
      trial: async (businessId, planId) => {
        const [row] = await tx.$queryRaw<{ ends: Date | null }[]>`
          select partner_trial(${businessId}::uuid, ${planId}::uuid) as ends`;
        return row!.ends;
      },
      agree: async (termsId) => {
        const [row] = await tx.$queryRaw<{ done: boolean }[]>`
          select partner_agree(${termsId}::uuid) as done`;
        return row!.done;
      },
      staff: async ({ memberId, phone, name, role, active }) => {
        const [row] = await tx.$queryRaw<{ what: 'done' | 'denied' | 'elsewhere' }[]>`
          select partner_staff(${memberId}::uuid, ${phone}, ${name}, ${role},
            ${active ? 'active' : 'inactive'}) as what`;
        return row!.what;
      },
      log: async (action, after = {}) => {
        await tx.$queryRaw`select partner_log(${action}, ${JSON.stringify(after)}::jsonb)::text`;
      },
    } satisfies PartnerScope);
  }

  return {
    /**
     * One transaction of the person whose session has this hash. null: nobody is there. Who the person
     * is and which reseller it is, comes from the database and from nowhere else.
     */
    withPartner<T>(hash: string, fn: (scope: PartnerScope) => Promise<T>): Promise<T | null> {
      return inContext(hash, async (tx) => {
        const [me] = await tx.$queryRaw<PartnerPerson[]>`
          select "memberId"::text, "resellerId"::text, "userId"::text, "role", "name"
          from partner_member()`;
        if (!me) return null;
        await tx.$queryRaw`select partner_seen()::text as done`;
        const [house] = await tx.$queryRaw<PartnerHouse[]>`
          select "id"::text, "name", "region"::text, "status", "level", "stage", "stageAt",
            "createdAt" from "Reseller"`;
        return fn(scopeOf(tx, Object.freeze(me), Object.freeze(house!)));
      });
    },
    leave: (hash: string): Promise<void> =>
      inContext(hash, async (tx) => {
        await tx.$queryRaw`select partner_leave()::text as done`;
      }),
    async newId(): Promise<string> {
      const [row] = await prisma.$queryRaw<{ id: string }[]>`select uuidv7()::text as id`;
      return row!.id;
    },
    close: () => prisma.$disconnect(),
  };
}
export type PartnerDatabase = ReturnType<typeof createPartnerDatabase>;
export const openPartnerDatabase = (url: string, poolSize = 5): PartnerDatabase =>
  createPartnerDatabase(createClient(url, poolSize));
