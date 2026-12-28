import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { allows, authorize } from '@/lib/access';
import { requireModule } from '@/lib/business/modules';
import { writeAudit } from '@/lib/audit';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { formatNumber } from '@/lib/text/digits';
import { searchText } from '@/lib/text/normalize';
import { catalogueBranch, findWarehouse } from './branches';
import { amount, audited, begin, code, currencyOf, line, lines, look, price } from './common';
import { stepOf } from './pricing';
import { shopSetting } from './setting';

/** More would be a table that nobody can read, and a mistake most of the time. */
export const LIMITS = { options: 3, values: 40, variants: 250 } as const;

const option = z.strictObject({
  name: line(40),
  values: z.array(line(40)).min(1).max(LIMITS.values),
});
const options = z
  .array(option)
  .max(LIMITS.options)
  .refine((all) => new Set(all.map(({ name }) => searchText(name))).size === all.length)
  .refine((all) =>
    all.every(({ values }) => new Set(values.map(searchText)).size === values.length),
  )
  .refine((all) => all.reduce((count, { values }) => count * values.length, 1) <= LIMITS.variants);
type Options = z.output<typeof options>;
const status = z.enum(['draft', 'active', 'archived']);
const id = z.uuid();
const mayBeId = z.uuid().nullable().default(null);
const details = z.strictObject({
  name: line(200),
  description: lines(2_000).default(''),
  categoryId: mayBeId,
  taxRateId: mayBeId,
  trackStock: z.boolean().default(true),
  status: status.default('active'),
});
const newProduct = details.extend({
  options: options.default([]),
  price: amount,
  compareAt: amount.nullable().default(null),
  cost: amount.nullable().default(null),
  sku: code(40).nullable().default(null),
  barcode: code(40).nullable().default(null),
});
export type NewProduct = z.input<typeof newProduct>;

/** One combination is there once, however its letters are written. */
export const keyOf = (values: readonly string[]): string => JSON.stringify(values.map(searchText));

/** Every combination, the first option changing last: all sizes of one colour stand together. */
export const combinations = (all: Options): string[][] =>
  all.reduce<string[][]>(
    (done, { values }) => done.flatMap((start) => values.map((value) => [...start, value])),
    [[]],
  );

/** What was typed is searched as it is: the signs of a pattern are only signs. */
export const literal = (text: string): string => text.replace(/[\\%_]/g, '\\$&');

/** «مانتو آوا، کرم، ۴۰» */
export const titleOf = (name: string, values: readonly string[]): string =>
  [name, ...values].join('، ');

/** The category and the tax must be there: a deleted one is not chosen again. */
async function checkLinks({ tx }: TenantScope, data: z.output<typeof details>) {
  const { categoryId, taxRateId } = data;
  const open = (linkId: string) => ({ where: { id: linkId, deletedAt: null } });
  if (categoryId && !(await tx.productCategory.count(open(categoryId))))
    throw new AppError('not_found');
  if (taxRateId && !(await tx.taxRate.count(open(taxRateId)))) throw new AppError('not_found');
}

async function checkCodes(
  { tx }: TenantScope,
  codes: { sku?: string[]; barcode?: string[] },
  except: readonly string[] = [],
) {
  const { sku = [], barcode = [] } = codes;
  if (new Set(sku).size !== sku.length || new Set(barcode).size !== barcode.length)
    throw new AppError('shop.code_taken');
  const taken = await tx.productVariant.count({
    where: {
      id: { notIn: [...except] },
      OR: [{ sku: { in: sku } }, { barcode: { in: barcode } }],
    },
  });
  if (taken) throw new AppError('shop.code_taken');
}

/** A short number that nobody has used: people read it aloud on the phone. */
async function freeSku({ tx }: TenantScope): Promise<string> {
  for (let digits = 5; digits < 12; digits++) {
    const base = 'P' + randomInt(10 ** (digits - 1), 10 ** digits);
    if (!(await tx.productVariant.count({ where: { sku: { startsWith: base } } }))) return base;
  }
  throw new AppError('shop.code_taken');
}

export async function createProduct(scope: TenantScope, raw: NewProduct) {
  await begin(scope, 'product.edit');
  await authorize(scope, 'price.change');
  return addProduct(scope, newProduct.parse(raw));
}

/** Without asking for rights: the caller has. Also for the import. */
export async function addProduct(scope: TenantScope, data: z.output<typeof newProduct>) {
  const { tx, businessId } = scope;
  const { options: chosen, price: unit, compareAt, cost, sku, barcode, ...product } = data;
  const { currency } = await shopSetting(scope);
  price(unit, currency);
  if (compareAt !== null && price(compareAt, currency) <= unit)
    throw new AppError('shop.compare_price');
  if (cost !== null) price(cost, currency);
  const all = combinations(chosen);
  if (barcode && all.length > 1) throw new AppError('shop.code_taken');
  await checkLinks(scope, product);
  const base = sku ?? (await freeSku(scope));
  const skus = all.map((_, index) => (all.length === 1 ? base : `${base}-${index + 1}`));
  await checkCodes(scope, { sku: skus, barcode: barcode ? [barcode] : [] });
  const row = await tx.product.create({
    data: { ...product, businessId, currency, searchName: searchText(product.name) },
    select: { id: true, version: true },
  });
  if (chosen.length)
    await tx.productOption.createMany({
      data: chosen.map((one, position) => ({ ...one, position, businessId, productId: row.id })),
    });
  await tx.productVariant.createMany({
    data: all.map((values, position) => ({
      businessId,
      productId: row.id,
      position,
      values,
      key: keyOf(values),
      sku: skus[position]!,
      barcode,
      price: unit,
      compareAt,
      cost,
    })),
  });
  await writeAudit(scope, {
    action: 'product.create',
    targetType: 'Product',
    targetId: row.id,
    after: { name: product.name, status: product.status, variants: all.length },
  });
  return row;
}

const revision = z.strictObject({ id, version: z.int().positive() });

export async function editProduct(
  scope: TenantScope,
  raw: z.input<typeof revision> & z.input<typeof details>,
) {
  await begin(scope, 'product.edit');
  const { id: productId, version, ...data } = revision.extend(details.shape).parse(raw);
  const { tx } = scope;
  const before = await tx.product.findFirst({
    where: { id: productId },
    select: { version: true, name: true, status: true, taxRateId: true, categoryId: true },
  });
  if (!before) throw new AppError('not_found');
  // A tax that was deleted meanwhile may stay with its product, only not be chosen again.
  await checkLinks(scope, {
    ...data,
    categoryId: data.categoryId === before.categoryId ? null : data.categoryId,
    taxRateId: data.taxRateId === before.taxRateId ? null : data.taxRateId,
  });
  if (data.taxRateId !== before.taxRateId) await authorize(scope, 'price.change');
  const { count } = await tx.product.updateMany({
    where: { id: productId, version },
    data: { ...data, searchName: searchText(data.name), version: { increment: 1 } },
  });
  if (!count) throw new AppError('crm.conflict');
  await writeAudit(scope, {
    action: 'product.update',
    targetType: 'Product',
    targetId: productId,
    before: { name: before.name, status: before.status },
    after: { name: data.name, status: data.status },
  });
}

const newOptions = z.strictObject({ ...revision.shape, options });
/**
 * New colours or sizes. What was there keeps its price, code and stock; new combinations take the
 * price of the first one; what is not wanted any more is switched off, because orders point to it.
 */
export async function setOptions(scope: TenantScope, raw: z.input<typeof newOptions>) {
  await begin(scope, 'product.edit');
  const { id: productId, version, options: chosen } = newOptions.parse(raw);
  const { tx, businessId } = scope;
  const { count } = await tx.product.updateMany({
    where: { id: productId, version },
    data: { version: { increment: 1 } },
  });
  if (!count) {
    if (!(await tx.product.count({ where: { id: productId } }))) throw new AppError('not_found');
    throw new AppError('crm.conflict');
  }
  const old = await tx.productVariant.findMany({
    where: { productId },
    orderBy: [{ enabled: 'desc' }, { position: 'asc' }],
  });
  const first = old[0];
  if (!first) throw new AppError('not_found');
  const byKey = new Map(old.map((variant) => [variant.key, variant]));
  const all = combinations(chosen).map((values, position) => ({
    values,
    position,
    key: keyOf(values),
  }));
  const wanted = new Set(all.map(({ key }) => key));
  const base = first.sku.replace(/-\d+$/, '');
  const used = new Set(
    (
      await tx.productVariant.findMany({
        where: { sku: { startsWith: base } },
        select: { sku: true },
      })
    ).map(({ sku }) => sku),
  );
  let next = 1;
  const freeCode = () => {
    while (used.has(`${base}-${next}`)) next++;
    used.add(`${base}-${next}`);
    return `${base}-${next}`;
  };
  const made: typeof all = [];
  for (const one of all) {
    const same = byKey.get(one.key);
    if (!same) made.push(one);
    else
      await tx.productVariant.updateMany({
        where: { id: same.id },
        data: {
          values: one.values,
          position: one.position,
          enabled: true,
          version: { increment: 1 },
        },
      });
  }
  if (made.length)
    await tx.productVariant.createMany({
      data: made.map((one) => ({
        ...one,
        businessId,
        productId,
        sku: freeCode(),
        price: first.price,
        compareAt: first.compareAt,
        cost: first.cost,
      })),
    });
  const gone = old.filter(({ key, enabled }) => enabled && !wanted.has(key));
  await tx.productVariant.updateMany({
    where: { id: { in: gone.map((variant) => variant.id) } },
    data: { enabled: false, version: { increment: 1 } },
  });
  // Written again as a whole. The rows are kept, because nobody may delete them.
  const rows = await tx.productOption.findMany({
    where: { productId },
    orderBy: { position: 'asc' },
  });
  for (const [position, one] of chosen.entries()) {
    const row = rows[position];
    if (row)
      await tx.productOption.updateMany({
        where: { id: row.id },
        data: { ...one, version: { increment: 1 } },
      });
    else await tx.productOption.create({ data: { ...one, businessId, productId, position } });
  }
  await tx.productOption.updateMany({
    where: { productId, position: { gte: chosen.length } },
    data: { values: [], version: { increment: 1 } },
  });
  await writeAudit(scope, {
    action: 'product.options',
    targetType: 'Product',
    targetId: productId,
    after: { made: made.length, removed: gone.length, variants: all.length },
  });
}

const variantChange = z.strictObject({
  variantId: id,
  price: amount.optional(),
  compareAt: amount.nullable().optional(),
  cost: amount.nullable().optional(),
  sku: code(40).optional(),
  barcode: code(40).nullable().optional(),
  enabled: z.boolean().optional(),
});
const variantChanges = z.strictObject({
  productId: id,
  changes: z.array(variantChange).min(1).max(LIMITS.variants),
});
/** What was typed in the grid or in the list of the codes. Prices need their own right. */
export async function editVariants(scope: TenantScope, raw: z.input<typeof variantChanges>) {
  const { productId, changes } = variantChanges.parse(raw);
  const isMoney = changes.some(
    (one) => one.price !== undefined || one.compareAt !== undefined || one.cost !== undefined,
  );
  const isOther = changes.some(
    (one) => one.sku !== undefined || one.barcode !== undefined || one.enabled !== undefined,
  );
  await begin(scope, isMoney ? 'price.change' : 'product.edit');
  if (isMoney && isOther) await authorize(scope, 'product.edit');
  const { tx } = scope;
  const { currency } = await shopSetting(scope);
  const known = new Map(
    (
      await tx.productVariant.findMany({
        where: { productId, id: { in: changes.map((one) => one.variantId) } },
      })
    ).map((variant) => [variant.id, variant]),
  );
  const next = changes.map(({ variantId, ...change }) => {
    const old = known.get(variantId);
    if (!old) throw new AppError('not_found');
    const [unit, compareAt] = [
      change.price ?? old.price,
      change.compareAt === undefined ? old.compareAt : change.compareAt,
    ];
    price(unit, currency);
    if (change.cost) price(change.cost, currency);
    if (change.compareAt) price(change.compareAt, currency);
    if (compareAt !== null && compareAt <= unit) {
      // Whoever raises the price above the old crossed-out one has not made a mistake.
      if (change.compareAt !== undefined) throw new AppError('shop.compare_price');
      return { old, change: { ...change, compareAt: null } };
    }
    return { old, change };
  });
  await checkCodes(
    scope,
    {
      sku: next.flatMap(({ change }) => change.sku ?? []),
      barcode: next.flatMap(({ change }) => change.barcode ?? []),
    },
    changes.map((one) => one.variantId),
  );
  // Two variants can change their codes with each other, so the old ones go away first.
  for (const { old, change } of next)
    if (change.sku !== undefined || change.barcode !== undefined)
      await tx.productVariant.updateMany({
        where: { id: old.id },
        data: {
          ...(change.sku === undefined ? {} : { sku: '\u0001' + old.id }),
          ...(change.barcode === undefined ? {} : { barcode: null }),
        },
      });
  for (const { old, change } of next)
    await tx.productVariant.updateMany({
      where: { id: old.id },
      data: { ...change, version: { increment: 1 } },
    });
  const shown = (one: { price?: bigint; sku?: string }) => ({
    ...(one.sku === undefined ? {} : { sku: one.sku }),
    ...(one.price === undefined ? {} : { price: audited(one.price, currency) }),
  });
  await writeAudit(scope, {
    action: isMoney ? 'product.price' : 'product.codes',
    targetType: 'Product',
    targetId: productId,
    // The first ones are enough to understand it, and the entry stays small.
    before: {
      changes: next.slice(0, 20).map(({ old, change }) => ({
        sku: old.sku,
        ...(change.price === undefined ? {} : { price: audited(old.price, currency) }),
      })),
    },
    after: { count: next.length, changes: next.slice(0, 20).map(({ change }) => shown(change)) },
  });
}

const bulk = z.strictObject({
  ids: z.array(id).min(1).max(200),
  change: z.discriminatedUnion('what', [
    z.strictObject({ what: z.literal('status'), status }),
    z.strictObject({ what: z.literal('category'), categoryId: mayBeId }),
    z.strictObject({ what: z.literal('tax'), taxRateId: mayBeId }),
    /** Hundredths of a percent, also less than zero. */
    z.strictObject({ what: z.literal('price'), percent: z.int().min(-9_000).max(100_000) }),
  ]),
});
/** One change for all chosen products. */
export async function editProducts(scope: TenantScope, raw: z.input<typeof bulk>) {
  const { ids, change } = bulk.parse(raw);
  await begin(scope, 'product.edit');
  if (change.what === 'price' || change.what === 'tax') await authorize(scope, 'price.change');
  const { tx } = scope;
  const where = { id: { in: ids } };
  if ((await tx.product.count({ where })) !== new Set(ids).size) throw new AppError('not_found');
  if (change.what === 'price') {
    const { currency } = await shopSetting(scope);
    const step = stepOf(currency);
    const factor = BigInt(10_000 + change.percent);
    // Half a toman goes up. A crossed-out price that is no longer higher goes away.
    await tx.$executeRaw`
      with p as (
        select "id", floor(("price"::numeric * ${factor}::bigint / 10000 / ${step}::bigint) + 0.5)
          * ${step}::bigint as "next"
        from "ProductVariant" where "productId" = any(${ids}::uuid[]) and "enabled"
      )
      update "ProductVariant" v set "price" = p."next"::bigint, "version" = v."version" + 1,
        "updatedAt" = now(),
        "compareAt" = case when v."compareAt" > p."next" then v."compareAt" end
      from p where p."id" = v."id"`;
    const highest = await tx.productVariant.aggregate({
      where: { productId: { in: ids } },
      _max: { price: true },
    });
    price(highest._max.price ?? 0n, currency);
  } else {
    if (change.what === 'category' && change.categoryId)
      if (!(await tx.productCategory.count({ where: { id: change.categoryId, deletedAt: null } })))
        throw new AppError('not_found');
    if (change.what === 'tax' && change.taxRateId)
      if (!(await tx.taxRate.count({ where: { id: change.taxRateId, deletedAt: null } })))
        throw new AppError('not_found');
    const data =
      change.what === 'status'
        ? { status: change.status }
        : change.what === 'category'
          ? { categoryId: change.categoryId }
          : { taxRateId: change.taxRateId };
    await tx.product.updateMany({ where, data: { ...data, version: { increment: 1 } } });
  }
  await writeAudit(scope, {
    action: 'product.bulk',
    targetType: 'Product',
    targetId: ids[0]!,
    after: {
      count: ids.length,
      ...change,
      ...(change.what === 'price' ? { percent: change.percent / 100 } : {}),
    },
  });
}

const filter = z.strictObject({
  q: z.string().max(200).default(''),
  status: status.nullable().default(null),
  categoryId: mayBeId,
  before: id.optional(),
});
export const PAGE = 50;
type Totals = {
  productId: string;
  variants: number;
  low: bigint;
  high: bigint;
  onHand: number;
  free: number;
  missing: number;
};
/** The list: the newest first, with the prices from and to and what is left. */
export async function products(scope: TenantScope, raw: z.input<typeof filter> = {}) {
  const { access } = await look(scope, 'product.view');
  const { q, status: wanted, categoryId, before } = filter.parse(raw);
  const { tx } = scope;
  const found = q.trim() && {
    OR: [
      ...(searchText(q) ? [{ searchName: { contains: literal(searchText(q)) } }] : []),
      {
        variants: {
          some: {
            OR: [
              { sku: { startsWith: literal(q.trim().toUpperCase()) } },
              { barcode: q.trim().toUpperCase() },
            ],
          },
        },
      },
    ],
  };
  const rows = await tx.product.findMany({
    where: {
      status: wanted ?? { not: 'archived' },
      ...(categoryId ? { categoryId } : {}),
      ...(before ? { id: { lt: before } } : {}),
      ...(found || {}),
    },
    orderBy: { id: 'desc' },
    take: PAGE,
    select: {
      id: true,
      name: true,
      status: true,
      currency: true,
      trackStock: true,
      version: true,
      category: { select: { name: true } },
    },
  });
  const branch = await catalogueBranch(scope, access);
  const warehouse = await findWarehouse(scope, branch.id);
  const totals = await tx.$queryRaw<Totals[]>`
    select v."productId"::text, count(*)::int as "variants", min(coalesce(p.price,v.price)) as "low",
      max(coalesce(p.price,v.price)) as "high", coalesce(sum(s."onHand"), 0)::int as "onHand",
      coalesce(sum(greatest(s."onHand" - s."held", 0)), 0)::int as "free",
      count(*) filter (where coalesce(s."onHand" - s."held", 0) <= 0)::int as "missing"
    from "ProductVariant" v
      left join "BranchPrice" p on p."businessId" = v."businessId" and p."variantId" = v."id"
        and p."branchId" = ${branch.id}::uuid and p."deletedAt" is null
      left join "StockItem" s on s."businessId" = v."businessId" and s."warehouseId" = ${warehouse?.id ?? null}::uuid
        and s."variantId" = v."id"
    where v."productId" = any(${rows.map((row) => row.id)}::uuid[]) and v."enabled"
    group by 1`;
  const of = new Map(totals.map((one) => [one.productId, one]));
  return rows.map(({ category, currency, ...row }) => {
    const { low = 0n, high = 0n, variants = 0, free = 0, missing = 0 } = of.get(row.id) ?? {};
    return {
      ...row,
      currency: currencyOf(currency),
      category: category?.name ?? null,
      branch,
      low,
      high,
      variants,
      free,
      missing,
    };
  });
}

/** The page of one product. What the goods have cost is only for people who work with the stock. */
export async function productById(scope: TenantScope, productId: string, branchId?: string) {
  const { access } = await look(scope, 'product.view');
  const { tx } = scope;
  const row = await tx.product.findFirst({
    where: { id: id.parse(productId) },
    include: {
      options: {
        where: { values: { isEmpty: false } },
        orderBy: { position: 'asc' },
        select: { name: true, values: true },
      },
      variants: { orderBy: [{ enabled: 'desc' }, { position: 'asc' }], take: 2 * LIMITS.variants },
      images: {
        where: { deletedAt: null },
        orderBy: [{ position: 'asc' }, { id: 'asc' }],
        select: { id: true, name: true, size: true, status: true, received: true },
      },
      category: { select: { id: true, name: true } },
      taxRate: { select: { id: true, name: true, rate: true, included: true } },
    },
  });
  if (!row) throw new AppError('not_found');
  const branch = await catalogueBranch(scope, access, branchId);
  const warehouse = await findWarehouse(scope, branch.id);
  const stock = new Map(
    (warehouse
      ? await tx.stockItem.findMany({
          where: { variant: { productId: row.id }, warehouseId: warehouse.id },
          select: { variantId: true, onHand: true, held: true, averageCost: true },
        })
      : []
    ).map((item) => [item.variantId, item]),
  );
  const prices = await scope.tx.branchPrice.findMany({
    where: { branchId: branch.id, variant: { productId: row.id } },
    select: { variantId: true, version: true, price: true, currency: true, deletedAt: true },
  });
  const byId = new Map(prices.map((row) => [row.variantId, row]));
  const seesCost = allows(access, 'stock.view');
  return {
    ...row,
    branch,
    currency: currencyOf(row.currency),
    variants: row.variants.map(({ cost, ...variant }) => {
      const local = byId.get(variant.id);
      const { onHand = 0, held = 0, averageCost = null } = stock.get(variant.id) ?? {};
      return {
        id: variant.id,
        values: variant.values,
        sku: variant.sku,
        barcode: variant.barcode,
        price: variant.price,
        priceVersion: local?.version ?? 0,
        override: local && !local.deletedAt && local.currency === row.currency ? local.price : null,
        compareAt: variant.compareAt,
        enabled: variant.enabled,
        onHand,
        held,
        free: Math.max(0, onHand - held),
        cost: seesCost ? cost : null,
        averageCost: seesCost && onHand > 0 ? averageCost : null,
      };
    }),
  };
}

const category = z.strictObject({
  id: id.optional(),
  version: z.int().positive().optional(),
  name: line(80),
  parentId: mayBeId,
  position: z.int().min(0).max(999).default(0),
});
/** Two levels are enough for a shop in a chat, and nobody gets lost in them. */
export async function saveCategory(scope: TenantScope, raw: z.input<typeof category>) {
  await begin(scope, 'product.edit');
  const { id: categoryId, version, ...data } = category.parse(raw);
  const { tx, businessId } = scope;
  if (data.parentId) {
    const parent = await tx.productCategory.findFirst({
      where: { id: data.parentId, deletedAt: null },
      select: { parentId: true },
    });
    const hasChildren =
      categoryId &&
      (await tx.productCategory.count({ where: { parentId: categoryId, deletedAt: null } }));
    if (!parent) throw new AppError('not_found');
    if (parent.parentId || hasChildren || data.parentId === categoryId)
      throw new AppError('shop.category_depth');
  }
  const same = await tx.productCategory.findMany({
    where: { parentId: data.parentId, deletedAt: null, NOT: { id: categoryId } },
    select: { name: true },
  });
  if (same.some(({ name }) => searchText(name) === searchText(data.name)))
    throw new AppError('shop.name_taken');
  let saved = categoryId;
  if (!categoryId)
    saved = (
      await tx.productCategory.create({ data: { ...data, businessId }, select: { id: true } })
    ).id;
  else {
    const { count } = await tx.productCategory.updateMany({
      where: { id: categoryId, version, deletedAt: null },
      data: { ...data, version: { increment: 1 } },
    });
    if (!count) throw new AppError('crm.conflict');
  }
  await writeAudit(scope, {
    action: 'product.category',
    targetType: 'ProductCategory',
    targetId: saved!,
    after: { name: data.name },
  });
  return saved!;
}

/** Its products stay, without a category. */
export async function removeCategory(scope: TenantScope, raw: z.input<typeof revision>) {
  await begin(scope, 'product.edit');
  const { id: categoryId, version } = revision.parse(raw);
  const { tx } = scope;
  if (await tx.productCategory.count({ where: { parentId: categoryId, deletedAt: null } }))
    throw new AppError('shop.category_full');
  const { count } = await tx.productCategory.updateMany({
    where: { id: categoryId, version, deletedAt: null },
    data: { deletedAt: await databaseNow(tx), version: { increment: 1 } },
  });
  if (!count) throw new AppError('crm.conflict');
  await tx.product.updateMany({ where: { categoryId }, data: { categoryId: null } });
  await writeAudit(scope, {
    action: 'product.categoryRemove',
    targetType: 'ProductCategory',
    targetId: categoryId,
  });
}

export async function categories(scope: TenantScope) {
  await look(scope, 'product.view');
  return scope.tx.productCategory.findMany({
    where: { deletedAt: null },
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    select: { id: true, name: true, parentId: true, position: true, version: true },
  });
}

const tax = z.strictObject({
  name: line(60),
  /** Hundredths of a percent. */
  rate: z.int().min(0).max(10_000),
  included: z.boolean(),
});
/** A rate is not changed: old orders and new ones would look alike. A new one takes its place. */
export async function addTaxRate(scope: TenantScope, raw: z.input<typeof tax>) {
  await begin(scope, 'price.change');
  const data = tax.parse(raw);
  const { id: rateId } = await scope.tx.taxRate.create({
    data: { ...data, businessId: scope.businessId },
    select: { id: true },
  });
  await writeAudit(scope, {
    action: 'product.tax',
    targetType: 'TaxRate',
    targetId: rateId,
    after: { ...data, rate: data.rate / 100 },
  });
  return rateId;
}
export async function removeTaxRate(scope: TenantScope, rateId: string) {
  await begin(scope, 'price.change');
  const { tx } = scope;
  if (await tx.product.count({ where: { taxRateId: rateId, status: { not: 'archived' } } }))
    throw new AppError('shop.tax_used');
  const { count } = await tx.taxRate.updateMany({
    where: { id: id.parse(rateId), deletedAt: null },
    data: { deletedAt: await databaseNow(tx) },
  });
  if (!count) throw new AppError('not_found');
  await writeAudit(scope, { action: 'product.taxRemove', targetType: 'TaxRate', targetId: rateId });
}
export async function taxRates(scope: TenantScope) {
  await look(scope, 'product.view');
  return scope.tx.taxRate.findMany({
    where: { deletedAt: null },
    orderBy: { id: 'asc' },
    select: { id: true, name: true, rate: true, included: true },
  });
}

/** «۱۰٪», «۹٫۵٪» from hundredths of a percent. */
export function percentText(rate: number | bigint, locale: 'fa' | 'en'): string {
  const value = BigInt(rate);
  const [whole, part] = [
    value / 100n,
    (value % 100n).toString().padStart(2, '0').replace(/0+$/, ''),
  ];
  const shown = formatNumber(whole, locale);
  const rest =
    part &&
    (locale === 'fa' ? '٫' : '.') + [...part].map((d) => formatNumber(Number(d), locale)).join('');
  return shown + rest + (locale === 'fa' ? '٪' : '%');
}

/** Only branches the person can work in may be selected, including as a transfer destination. */
export async function inventory(scope: TenantScope, productId: string, branchId?: string) {
  const { access, grant } = await look(scope, 'stock.view');
  await requireModule(scope, 'branches');
  const product = await productById(scope, productId, branchId);
  const branches = await scope.tx.branch.findMany({
    where: {
      deletedAt: null,
      ...(grant.branches === 'all' ? {} : { id: { in: [...grant.branches] } }),
    },
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
  return {
    branches,
    branch: product.branch,
    name: product.name,
    currency: product.currency,
    tracked: product.trackStock,
    edit: allows(access, 'stock.edit') && product.trackStock,
    price: allows(access, 'price.change') && product.status !== 'archived',
    variants: product.variants.filter((v) => v.enabled),
  };
}
