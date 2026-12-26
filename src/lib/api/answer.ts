import { z } from 'zod';
import { hashToken } from '@/lib/accounts/token';
import { countAll, LIMITS } from '@/lib/accounts/limits';
import { accessOf, allows, authorize } from '@/lib/access';
import { limitTo } from '@/lib/access/records';
import { requireModule } from '@/lib/business/modules';
import { createContact } from '@/lib/crm/contacts';
import { createDeal } from '@/lib/crm/sales';
import { createTask } from '@/lib/crm/tasks';
import { databaseNow, type Database, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { IdempotencyConflictError, runOnce } from '@/lib/idempotency';
import { zoneOf } from '@/lib/pilot/journeys';
import { limitOf } from '@/lib/plans/limits';
import { createOrder } from '@/lib/shop/orders';
import { addDays, dayIn, instantOf } from '@/lib/time';
import { isKey } from './keys';
import { MODULE_OF, PER_MINUTE, SCOPES, type Scope } from './scopes';

// The public API, version 1. A key acts as the person who made it, with their rights, and with no
// more than its scopes. The same services do the work as behind the pages.

export type Asked = {
  method: string;
  /** After /api/v1, such as "customers/<id>". */
  path: string;
  query: URLSearchParams;
  authorization: string | null;
  idempotencyKey: string | null;
  body: unknown;
  /** Of the caller, for the count of wrong keys. */
  address: string;
};
export type Answer = { status: number; body: object; headers?: Record<string, string> };

const RESOURCES = ['customers', 'deals', 'tasks', 'products', 'orders', 'invoices'] as const;
type Resource = (typeof RESOURCES)[number];
const WRITABLE = ['customers', 'deals', 'tasks', 'orders'] as const;
type Writable = (typeof WRITABLE)[number];

const problem = (status: number, code: string, headers?: Record<string, string>): Answer => ({
  status,
  body: { error: { code } },
  ...(headers ? { headers } : {}),
});
/** The code of an expected error is stable, so it is told. Everything else says nothing. */
const STATUS: Record<string, number> = {
  'access.denied': 403,
  not_found: 404,
  'crm.conflict': 409,
};

/** The number of the day is used up. `wait`: seconds until the next day of the business. */
class DayOver extends AppError {
  constructor(readonly wait: number) {
    super('plan.api_day');
  }
}
/** Thrown to take back what a test key has done. */
class Undo extends Error {
  constructor(readonly result: Answer) {
    super('test key');
  }
}

export async function answer(
  db: Pick<Database, 'withTenant' | 'withAccounts'> & {
    keyOf: (hash: string) => Promise<{ keyId: string; businessId: string; userId: string } | null>;
  },
  asked: Asked,
): Promise<Answer> {
  const key = /^Bearer (\S{1,100})$/.exec(asked.authorization ?? '')?.[1];
  const found = key && isKey(key) ? await db.keyOf(hashToken(key)) : null;
  if (!found) {
    // A wrong key costs more than a good one, so nobody can try many.
    const wait = await count(db, `api:wrong:${asked.address}`, 30);
    return wait
      ? problem(429, 'rate', { 'Retry-After': String(wait) })
      : problem(401, 'key', { 'WWW-Authenticate': 'Bearer' });
  }
  const wait = await count(db, `api:key:${found.keyId}`, PER_MINUTE);
  if (wait) return problem(429, 'rate', { 'Retry-After': String(wait) });
  const [name = '', id, ...rest] = asked.path.split('/').filter(Boolean);
  if (rest.length) return problem(404, 'not_found');
  const { businessId, keyId, userId } = found;
  const within = <T>(work: (s: TenantScope) => Promise<T>) =>
    db.withTenant({ businessId, actor: { type: 'user', id: userId } }, work);
  try {
    // Counted before the work and by itself, so a refused request counts too.
    const own = await within((s) => admit(s, keyId));
    const result = await within(async (s) => {
      const done = await route(s, { ...asked, name, id }, own);
      if (own.isTest && asked.method !== 'GET') throw new Undo(done);
      return done;
    }).catch((error: unknown) => {
      if (error instanceof Undo) return error.result;
      throw error;
    });
    return own.isTest
      ? { ...result, headers: { ...result.headers, 'X-Test-Mode': 'true' } }
      : result;
  } catch (error) {
    if (error instanceof DayOver)
      return problem(429, error.code, { 'Retry-After': String(error.wait) });
    if (error instanceof AppError) return problem(STATUS[error.code] ?? 422, error.code);
    if (error instanceof IdempotencyConflictError) return problem(409, 'idempotency.other_request');
    if (error instanceof z.ZodError)
      return {
        status: 422,
        body: {
          error: {
            code: 'content',
            fields: error.issues.map(({ path }) => path.join('.')).slice(0, 20),
          },
        },
      };
    throw error;
  }
}

const count = async (db: Pick<Database, 'withAccounts'>, key: string, max: number) =>
  (
    await db.withAccounts(({ tx }) =>
      countAll(tx, [{ name: 'number', key: hashToken(key) }], {
        ...LIMITS,
        number: { max, seconds: 60 },
      }),
    )
  ).waitSeconds;

type Own = { keyId: string; scopes: string[]; isTest: boolean };
/** One more request of this day, against the number of the plan. All keys count together. */
async function admit(s: TenantScope, keyId: string): Promise<Own> {
  const key = await s.tx.apiKey.findFirst({ where: { id: keyId, revokedAt: null } });
  if (!key) throw new AppError('access.denied');
  const limit = await limitOf(s, 'api_calls');
  if (limit === 0) throw new AppError('plan.no_api');
  const now = await databaseNow(s.tx);
  const { zone } = await zoneOf(s);
  const today = dayIn(now, zone);
  const day = new Date(today);
  // One after the other, or many at the same moment would all still see room for one.
  if (limit !== null)
    await s.tx
      .$executeRaw`select pg_advisory_xact_lock(hashtextextended(${`api:${s.businessId}`}, 0))`;
  const { _sum } = await s.tx.apiUse.aggregate({ where: { day }, _sum: { count: true } });
  if (limit !== null && (_sum.count ?? 0) >= limit) {
    const over = instantOf(addDays(today, 1), '00:00', zone).getTime();
    throw new DayOver(Math.max(1, Math.ceil((over - now.getTime()) / 1000)));
  }
  await s.tx.apiUse.upsert({
    where: { businessId_day_keyId: { businessId: s.businessId, day, keyId } },
    create: { businessId: s.businessId, day, keyId, count: 1 },
    update: { count: { increment: 1 } },
  });
  // Once an hour is enough to see that a key is in use.
  if (!key.lastUsedAt || now.getTime() - key.lastUsedAt.getTime() > 3_600_000)
    await s.tx.apiKey.updateMany({ where: { id: keyId }, data: { lastUsedAt: now } });
  return { keyId, scopes: key.scopes, isTest: key.isTest };
}

const allow = async (s: TenantScope, own: Own, scope: Scope) => {
  if (!own.scopes.includes(scope)) throw new AppError('api.scope');
  return authorize(s, SCOPES[scope]);
};

async function route(
  s: TenantScope,
  { method, name, id, query, body, idempotencyKey }: Asked & { name: string; id?: string },
  own: Own,
): Promise<Answer> {
  if (name === 'me' && !id && method === 'GET') return me(s, own);
  const resource = RESOURCES.find((one) => one === name);
  if (!resource) return problem(404, 'not_found');
  const part = MODULE_OF[resource];
  if (method === 'GET') {
    const grant = await allow(s, own, `${resource}.read`);
    if (part) await requireModule(s, part);
    const limits = resource === 'products' ? {} : limitTo(grant);
    if (id) {
      if (!z.uuid().safeParse(id).success) return problem(404, 'not_found');
      const [row] = await read(s, resource, { ...limits, id }, 1);
      return row ? { status: 200, body: { data: row } } : problem(404, 'not_found');
    }
    const { limit, after } = page.parse(Object.fromEntries(query));
    const rows = await read(
      s,
      resource,
      { AND: [limits, after ? { id: { gt: after } } : {}] },
      limit + 1,
    );
    const shown = rows.slice(0, limit);
    return {
      status: 200,
      body: { data: shown, next: rows.length > limit ? shown.at(-1)!.id : null },
    };
  }
  const writable = WRITABLE.find((one) => one === resource);
  if (method !== 'POST' || !writable || id)
    return problem(405, 'method', { Allow: writable && !id ? 'GET, POST' : 'GET' });
  await allow(s, own, `${writable}.write`);
  if (part) await requireModule(s, part);
  if (!idempotencyKey || !/^[\w.:-]{8,100}$/.test(idempotencyKey))
    throw new AppError('idempotency.missing');
  // What a test key has done is taken back, so its keys never meet those of real work.
  const made = await runOnce(
    s,
    { scope: `api.${writable}`, key: `${own.keyId}:${idempotencyKey}`, request: body },
    async () => ({ id: await create(s, writable, body) }),
  );
  const grant = await authorize(s, SCOPES[`${writable}.read`]).catch((error: unknown) => {
    if (error instanceof AppError) return null;
    throw error;
  });
  // Whoever may only write hears the id and nothing else.
  const [row] =
    grant && own.scopes.includes(`${writable}.read`)
      ? await read(s, writable, { ...limitTo(grant), id: made.id }, 1)
      : [];
  return { status: 201, body: { data: row ?? made } };
}

const page = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  after: z.uuid().optional(),
});

async function me(s: TenantScope, own: Own): Promise<Answer> {
  const { name, region } = await s.tx.business.findUniqueOrThrow({
    where: { id: s.businessId },
    select: { name: true, region: true },
  });
  return {
    status: 200,
    body: {
      data: { business: { id: s.businessId, name, region }, scopes: own.scopes, test: own.isTest },
    },
  };
}

const phone = z.string().max(64);
const inputs = {
  customers: z.strictObject({
    name: z.string().max(800),
    kind: z.enum(['person', 'company']).optional(),
    phones: z.array(phone).max(20).optional(),
    emails: z.array(z.string().max(320)).max(20).optional(),
    tags: z.array(z.string().max(192)).max(40).optional(),
    branchId: z.uuid().optional(),
  }),
  deals: z.strictObject({
    title: z.string().max(800),
    customerId: z.uuid(),
    pipelineId: z.uuid().optional(),
    /** In the unit that people use: toman in Iran. */
    amount: z.string().max(30),
    currency: z.enum(['IRR', 'USD']),
  }),
  tasks: z.strictObject({
    title: z.string().max(800),
    customerId: z.uuid(),
    dueAt: z.iso
      .datetime({ offset: true })
      .refine((at) => Math.abs(new Date(at).getUTCFullYear() - 2050) <= 50),
  }),
  orders: z.strictObject({
    customerId: z.uuid(),
    lines: z
      .array(z.strictObject({ variantId: z.uuid(), quantity: z.int().min(1).max(10_000) }))
      .min(1)
      .max(100),
  }),
};
async function create(s: TenantScope, resource: Writable, body: unknown): Promise<string> {
  switch (resource) {
    case 'customers': {
      const { branchId, ...data } = inputs.customers.parse(body);
      const access = await accessOf(s);
      const first =
        branchId ??
        (
          await s.tx.branch.findFirst({
            where: {
              deletedAt: null,
              ...(access && access.branches !== 'all' ? { id: { in: [...access.branches] } } : {}),
            },
            orderBy: { id: 'asc' },
            select: { id: true },
          })
        )?.id;
      if (!first) throw new AppError('not_found');
      return (await createContact(s, { ...data, branchId: first })).id;
    }
    case 'deals': {
      const { customerId, pipelineId, ...data } = inputs.deals.parse(body);
      const pipeline =
        pipelineId ??
        (
          await s.tx.pipeline.findFirst({
            where: { deletedAt: null },
            orderBy: { id: 'asc' },
            select: { id: true },
          })
        )?.id;
      if (!pipeline) throw new AppError('not_found');
      return (await createDeal(s, { ...data, contactId: customerId, pipelineId: pipeline })).id;
    }
    case 'tasks': {
      const { customerId, dueAt, title } = inputs.tasks.parse(body);
      return (await createTask(s, { title, contactId: customerId, dueAt: new Date(dueAt) })).id;
    }
    case 'orders': {
      // A draft. Placing it holds goods and asks for money, so a person does that.
      const { customerId, lines } = inputs.orders.parse(body);
      return (await createOrder(s, { contactId: customerId, lines, place: false })).id;
    }
  }
}

type Row = { id: string } & Record<string, unknown>;
/** The shape of each resource. Fields are only ever added in version 1. Amounts are in the smallest unit. */
async function read(
  s: TenantScope,
  resource: Resource,
  where: object,
  take: number,
): Promise<Row[]> {
  const { tx } = s;
  const order = { where, take, orderBy: { id: 'asc' } } as const;
  switch (resource) {
    case 'customers': {
      const seesPhones = allows(await accessOf(s), 'customer.contact_details');
      const rows = await tx.contact.findMany({
        ...order,
        where: { AND: [where, { deletedAt: null, mergedIntoId: null }] },
        include: { identities: { select: { channel: true, value: true } } },
      });
      return rows.map((one) => {
        const of = (channel: string) =>
          one.identities.filter((each) => each.channel === channel).map(({ value }) => value);
        return {
          id: one.id,
          name: one.name,
          kind: one.kind,
          tags: one.tags,
          branchId: one.branchId,
          ...(seesPhones ? { phones: of('phone'), emails: of('email') } : {}),
          createdAt: one.createdAt,
          updatedAt: one.updatedAt,
        };
      });
    }
    case 'deals':
      return (
        await tx.deal.findMany({
          ...order,
          where: { AND: [where, { deletedAt: null }] },
          include: { stage: { select: { id: true, name: true, state: true, pipelineId: true } } },
        })
      ).map((one) => ({
        id: one.id,
        title: one.title,
        customerId: one.contactId,
        amount: String(one.value),
        currency: one.currency,
        pipelineId: one.stage.pipelineId,
        stage: { id: one.stage.id, name: one.stage.name, state: one.stage.state },
        createdAt: one.createdAt,
        updatedAt: one.updatedAt,
      }));
    case 'tasks':
      return (
        await tx.task.findMany({ ...order, where: { AND: [where, { deletedAt: null }] } })
      ).map((one) => ({
        id: one.id,
        title: one.title,
        customerId: one.contactId,
        dueAt: one.dueAt,
        completedAt: one.completedAt,
        createdAt: one.createdAt,
        updatedAt: one.updatedAt,
      }));
    case 'products':
      return (
        await tx.product.findMany({
          ...order,
          include: {
            variants: { orderBy: { position: 'asc' }, include: { stock: true } },
          },
        })
      ).map((one) => ({
        id: one.id,
        name: one.name,
        status: one.status,
        currency: one.currency,
        // What it has cost is nobody's business outside.
        variants: one.variants.map((each) => ({
          id: each.id,
          sku: each.sku,
          price: String(each.price),
          enabled: each.enabled,
          available: one.trackStock
            ? [each.stock]
                .flat()
                .reduce((sum, item) => sum + (item ? item.onHand - item.held : 0), 0)
            : null,
        })),
        updatedAt: one.updatedAt,
      }));
    case 'orders':
      return (
        await tx.order.findMany({ ...order, include: { lines: { orderBy: { position: 'asc' } } } })
      ).map((one) => ({
        id: one.id,
        number: one.number,
        customerId: one.contactId,
        status: one.status,
        currency: one.currency,
        total: String(one.total),
        paid: String(one.paid - one.refunded),
        lines: one.lines.map((line) => ({
          variantId: line.variantId,
          title: line.title,
          quantity: line.quantity,
          total: String(line.total),
        })),
        createdAt: one.createdAt,
        updatedAt: one.updatedAt,
      }));
    case 'invoices':
      return (await tx.invoice.findMany(order)).map((one) => ({
        id: one.id,
        kind: one.kind,
        status: one.status,
        year: one.year,
        number: one.number,
        customerId: one.contactId,
        orderId: one.orderId,
        currency: one.currency,
        total: String(one.total),
        paid: String(one.paid - one.refunded),
        credited: String(one.credited),
        issuedAt: one.issuedAt,
        dueOn: one.dueOn?.toISOString().slice(0, 10) ?? null,
        createdAt: one.createdAt,
        updatedAt: one.updatedAt,
      }));
  }
}
