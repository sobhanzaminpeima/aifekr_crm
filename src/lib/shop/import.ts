import { z } from 'zod';
import { authorize } from '@/lib/access';
import { onlyAllowed } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import { requireModule } from '@/lib/business/modules';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { enqueue } from '@/lib/outbox';
import { startReading, startWork } from '@/lib/staff/work';
import { searchText } from '@/lib/text/normalize';
import { addProduct, keyOf } from './catalog';
import { audited } from './common';
import { decide, type Known, type KnownProduct, type KnownVariant } from './import-plan';
import {
  nameKey,
  productProblems,
  productRow,
  savedColumns,
  type ProductPreview,
  type ProductReason,
  type ProductRow,
} from './import-read';
import { defaultWarehouse, shopSetting } from './setting';
import { byVariant, moveStock } from './stock';

export const PRODUCT_IMPORT_TOPIC = 'product.import';
const PAGE = 200;

export const importRules = z.strictObject({
  /** What the file says about the stock is a count of today; or it is only used for new goods. */
  stock: z.enum(['set', 'keep']),
  /** Are new goods sold at once? */
  status: z.enum(['active', 'draft']),
});
export type ImportRules = z.output<typeof importRules>;
const plan = z.object({
  columns: savedColumns,
  rules: importRules,
  excluded: z.int().nonnegative(),
});
/** What the page of an import needs to know from its JSON column. */
export const planOf = (mapping: unknown) => plan.parse(mapping);

/** Whoever brings goods in changes the catalogue, the prices and the stock at once. */
async function operator(scope: TenantScope, write = false): Promise<string> {
  if (write) await startWork(scope, 'data.import');
  else await startReading(scope, 'data.import');
  for (const action of ['product.edit', 'price.change', 'stock.edit'] as const)
    await authorize(scope, action);
  await requireModule(scope, 'shop');
  if (scope.actor.type !== 'user') throw new AppError('access.denied');
  return scope.actor.id;
}

const printable = (value: unknown) => JSON.stringify(value).replace(/\\u0000/g, '\\ufffd');

/** The titles of the last file that had them, so that nobody chooses the columns twice. */
export async function lastColumns(scope: TenantScope) {
  const actorId = await operator(scope);
  const last = await scope.tx.productImport.findFirst({
    where: { actorId },
    orderBy: { id: 'desc' },
    select: { mapping: true },
  });
  return plan.safeParse(last?.mapping).data?.columns ?? [];
}

export async function saveProductPreview(
  scope: TenantScope,
  rules: z.input<typeof importRules>,
  preview: ProductPreview,
) {
  const actorId = await operator(scope, true);
  const { businessId, tx } = scope;
  if (preview.asksUnit) throw new AppError('import.questions');
  if (!preview.lines.length) throw new AppError('import.file_empty');
  const batch = await tx.productImport.create({
    data: {
      businessId,
      actorId,
      mapping: JSON.parse(
        printable(
          plan.parse({
            columns: preview.saved,
            rules: importRules.parse(rules),
            excluded: preview.skipped,
          }),
        ),
      ),
      headers: preview.headers.map((title) => title.replaceAll('\0', '\ufffd')),
      total: preview.lines.length,
    },
    select: { id: true, version: true },
  });
  const records = preview.lines.map(({ data, original, row, problems }) => ({
    row,
    original,
    problems: productProblems.parse(problems),
    data: data ? productRow.parse(data) : {},
    state: data ? 'ready' : 'invalid',
  }));
  const values = printable(records);
  if (Buffer.byteLength(values) > 32 * 1024 * 1024) throw new AppError('import.file_too_large');
  await tx.$executeRaw`
    insert into "ProductImportRow"
      ("businessId", "importId", "row", "data", "original", "problems", "state")
    select ${businessId}::uuid, ${batch.id}::uuid, r.* from jsonb_to_recordset(${values}::jsonb)
      as r("row" integer, "data" jsonb, "original" jsonb, "problems" jsonb, "state" text)`;
  await writeAudit(scope, {
    action: 'product.importPreview',
    targetType: 'ProductImport',
    targetId: batch.id,
    after: { rows: records.length },
  });
  return batch;
}

export async function productImports(scope: TenantScope) {
  const actorId = await operator(scope);
  return scope.tx.productImport.findMany({ where: { actorId }, orderBy: { id: 'desc' }, take: 20 });
}

async function importOf(scope: TenantScope, actorId: string, id: string) {
  const found = await scope.tx.productImport.findFirst({
    where: { id: z.uuid().parse(id), actorId },
  });
  if (!found) throw new AppError('not_found');
  return found;
}

const variantFields = { id: true, productId: true, sku: true, barcode: true, key: true } as const;

/** Everything of the shop that these rows can mean. */
async function known({ tx }: TenantScope, importId: string, rows: ProductRow[]): Promise<Known> {
  const skus = rows.flatMap(({ sku }) => sku ?? []);
  const barcodes = rows.flatMap(({ barcode }) => barcode ?? []);
  const names = [...new Set(rows.map(nameKey).filter(Boolean))];
  const variants: KnownVariant[] = await tx.productVariant.findMany({
    where: { OR: [{ sku: { in: skus } }, { barcode: { in: barcodes } }] },
    select: variantFields,
  });
  const products = await tx.product.findMany({
    where: { searchName: { in: names }, status: { not: 'archived' } },
    orderBy: { id: 'asc' },
    select: {
      id: true,
      searchName: true,
      options: {
        where: { values: { isEmpty: false } },
        orderBy: { position: 'asc' },
        select: { name: true, values: true },
      },
      variants: { orderBy: { position: 'asc' }, select: variantFields },
    },
  });
  const byName = new Map<string, KnownProduct[]>();
  for (const product of products)
    byName.set(product.searchName, [...(byName.get(product.searchName) ?? []), product]);
  const codes = products.flatMap((product) => product.variants.map(({ sku }) => sku));
  const inFile = codes.length
    ? await tx.$queryRaw<{ sku: string }[]>`
        select distinct "data"->>'sku' as "sku" from "ProductImportRow"
        where "importId" = ${importId}::uuid and "data"->>'sku' = any(${codes}::text[])`
    : [];
  return {
    bySku: new Map(variants.map((variant) => [variant.sku, variant])),
    byBarcode: new Map(
      variants.flatMap((variant) => (variant.barcode ? [[variant.barcode, variant]] : [])),
    ),
    byName,
    codes: new Set(inFile.map(({ sku }) => sku)),
  };
}

/** The first rows, or those with a problem, and what would happen to each of them now. */
export async function productImport(scope: TenantScope, id: string) {
  const actorId = await operator(scope);
  const { tx } = scope;
  const batch = await importOf(scope, actorId, id);
  const [states, unclear, rows, stopped] = await Promise.all([
    tx.productImportRow.groupBy({ by: ['state'], where: { importId: id }, _count: true }),
    tx.productImportRow.count({ where: { importId: id, NOT: { problems: { equals: [] } } } }),
    tx.productImportRow.findMany({
      where: { importId: id },
      orderBy: { row: 'asc' },
      take: 10,
      select: { row: true, data: true, state: true, problems: true },
    }),
    tx.outboxEvent.count({
      where: { topic: PRODUCT_IMPORT_TOPIC, idempotencyKey: id, status: 'dead' },
    }),
  ]);
  const read = rows.map((row) => ({
    ...row,
    data: row.state === 'invalid' ? null : productRow.parse(row.data),
    problems: productProblems.parse(row.problems),
  }));
  const shop = await known(
    scope,
    id,
    read.flatMap(({ data }) => data ?? []),
  );
  return {
    ...batch,
    plan: planOf(batch.mapping),
    count: new Map(states.map(({ state, _count }) => [state, _count])),
    unclear,
    stopped: batch.status === 'queued' && stopped > 0,
    rows: read.map((row) => {
      if (!row.data || row.state !== 'ready') return { ...row, will: null };
      const decision = decide(row.data, shop);
      if (decision.do === 'refuse')
        return {
          ...row,
          will: 'refuse' as const,
          problems: [...row.problems, { row: row.row, column: null, reason: decision.reason }],
        };
      return { ...row, will: decision.do === 'update' ? ('change' as const) : ('add' as const) };
    }),
  };
}

export async function requestProductImport(
  scope: TenantScope,
  { id, version }: { id: string; version: number },
) {
  const actorId = await operator(scope, true);
  await importOf(scope, actorId, id);
  const { count } = await scope.tx.productImport.updateMany({
    where: { id, version, actorId, status: 'preview' },
    data: { version: { increment: 1 }, status: 'queued' },
  });
  if (count !== 1) throw new AppError('crm.conflict');
  await enqueue(scope, { topic: PRODUCT_IMPORT_TOPIC, idempotencyKey: id, payload: { id } });
  await writeAudit(scope, {
    action: 'product.importStart',
    targetType: 'ProductImport',
    targetId: id,
    after: { status: 'queued' },
  });
}

type Work = {
  scope: TenantScope;
  rules: ImportRules;
  currency: string;
  prices: { sku: string; from: string | null; to: string | null }[];
  categories: Map<string, string>;
  importId: string;
};
type Item = { id: string; row: number; data: ProductRow; problems: ProductReason[] };
type Done = { state: 'added' | 'changed' | 'same' | 'refused'; variantId?: string };

/** The category of a path. What is not there yet is made. */
async function categoryOf({ scope, categories }: Work, path: readonly string[]) {
  const { tx, businessId } = scope;
  let parentId: string | null = null;
  for (const [level, name] of path.entries()) {
    const key = JSON.stringify(path.slice(0, level + 1).map(searchText));
    let found = categories.get(key);
    if (!found) {
      const all: { id: string; name: string }[] = await tx.productCategory.findMany({
        where: { parentId, deletedAt: null },
        select: { id: true, name: true },
      });
      found = all.find((one) => searchText(one.name) === searchText(name))?.id;
      found ??= (
        await tx.productCategory.create({
          data: { businessId, name, parentId },
          select: { id: true },
        })
      ).id;
      categories.set(key, found);
    }
    parentId = found;
  }
  return parentId;
}

const big = (text: string | undefined) => (text === undefined ? undefined : BigInt(text));

/** Is the barcode free, or already here? Then only this value is left out. */
async function freeBarcode({ scope }: Work, item: Item, except?: string) {
  const { barcode } = item.data;
  if (!barcode) return undefined;
  const taken = await scope.tx.productVariant.count({
    where: { barcode, ...(except ? { id: { not: except } } : {}) },
  });
  if (!taken) return barcode;
  item.problems.push('code_taken');
  return undefined;
}

async function update(work: Work, item: Item, variantId: string): Promise<Done> {
  const { tx } = work.scope;
  const { data } = item;
  const old = await tx.productVariant.findFirst({
    where: { id: variantId },
    include: {
      product: { select: { id: true, name: true, description: true, categoryId: true } },
    },
  });
  if (!old) throw new AppError('not_found');
  const unit = big(data.price) ?? old.price;
  const next = {
    price: unit,
    cost: big(data.cost) ?? old.cost,
    // Without a word about it, a crossed-out price stays as long as it is higher.
    compareAt:
      big(data.compareAt) ?? (old.compareAt && old.compareAt > unit ? old.compareAt : null),
    barcode: (await freeBarcode(work, item, old.id)) ?? old.barcode,
  };
  const isChanged = (Object.keys(next) as (keyof typeof next)[]).some(
    (key) => next[key] !== old[key],
  );
  if (isChanged)
    await tx.productVariant.updateMany({
      where: { id: old.id },
      data: { ...next, version: { increment: 1 } },
    });
  if (next.price !== old.price)
    work.prices.push({
      sku: old.sku,
      from: audited(old.price, work.currency),
      to: audited(next.price, work.currency),
    });
  const { product } = old;
  const about = {
    description: data.description ?? product.description,
    categoryId: data.category ? await categoryOf(work, data.category) : product.categoryId,
    // With sizes and colours the name in a file is often the name of one of them.
    name: data.name && old.values.length === 0 ? data.name : product.name,
  };
  const isOther = (Object.keys(about) as (keyof typeof about)[]).some(
    (key) => about[key] !== product[key],
  );
  if (isOther)
    await tx.product.updateMany({
      where: { id: product.id },
      data: { ...about, searchName: searchText(about.name), version: { increment: 1 } },
    });
  return { state: isChanged || isOther ? 'changed' : 'same', variantId: old.id };
}

/** For a code that the program makes up: no goods have it, and no other row of the file brings it. */
async function isFreeCode({ scope: { tx }, importId }: Work, sku: string): Promise<boolean> {
  if (await tx.productVariant.count({ where: { sku } })) return false;
  const where = { importId, data: { path: ['sku'], equals: sku } };
  return (await tx.productImportRow.count({ where })) === 0;
}

/** One more colour or size of a product that is there. */
async function join(
  work: Work,
  item: Item,
  product: KnownProduct,
  values: string[],
): Promise<Done> {
  const { tx, businessId } = work.scope;
  const { data } = item;
  const siblings = await tx.productVariant.findMany({
    where: { productId: product.id },
    orderBy: { position: 'desc' },
    select: { sku: true, price: true, cost: true, position: true },
  });
  const [last] = siblings;
  if (!last) throw new AppError('not_found');
  const options = await tx.productOption.findMany({
    where: { productId: product.id, values: { isEmpty: false } },
    orderBy: { position: 'asc' },
  });
  for (const [index, option] of options.entries()) {
    const value = values[index]!;
    if (option.values.some((one) => searchText(one) === searchText(value))) continue;
    await tx.productOption.updateMany({
      where: { id: option.id },
      data: { values: { push: value }, version: { increment: 1 } },
    });
    product.options[index]?.values.push(value);
  }
  let sku = data.sku;
  const base = last.sku.replace(/-\d+$/, '');
  for (let next = siblings.length + 1; !sku; next++)
    if (await isFreeCode(work, `${base}-${next}`)) sku = `${base}-${next}`;
  const key = keyOf(values);
  const made = await tx.productVariant.create({
    data: {
      businessId,
      productId: product.id,
      position: last.position + 1,
      values,
      key,
      sku,
      barcode: (await freeBarcode(work, item)) ?? null,
      price: big(data.price) ?? last.price,
      compareAt: big(data.compareAt) ?? null,
      cost: big(data.cost) ?? last.cost,
    },
    select: variantFields,
  });
  product.variants.push(made);
  return { state: 'added', variantId: made.id };
}

async function create(work: Work, item: Item): Promise<{ done: Done; product: KnownProduct }> {
  const { tx } = work.scope;
  const { data } = item;
  const { id } = await addProduct(work.scope, {
    name: data.name!,
    description: data.description ?? '',
    categoryId: data.category ? await categoryOf(work, data.category) : null,
    taxRateId: null,
    trackStock: true,
    status: work.rules.status,
    options: data.options.map(({ name, value }) => ({ name, values: [value] })),
    price: BigInt(data.price!),
    compareAt: big(data.compareAt) ?? null,
    cost: big(data.cost) ?? null,
    sku: data.sku ?? null,
    barcode: (await freeBarcode(work, item)) ?? null,
  });
  const variants = await tx.productVariant.findMany({
    where: { productId: id },
    select: variantFields,
  });
  return {
    done: { state: 'added', variantId: variants[0]!.id },
    product: {
      id,
      searchName: nameKey(data),
      options: data.options.map(({ name, value }) => ({ name, values: [value] })),
      variants,
    },
  };
}

/** The stock of the rows is what somebody has counted: only the difference is written down. */
async function count(work: Work, importId: string, items: (Item & { done: Done })[]) {
  const { scope, rules } = work;
  const { tx } = scope;
  const { grant } = await startWork(scope, 'stock.edit');
  const warehouse = onlyAllowed({ ...grant, owner: null }, await defaultWarehouse(scope));
  const wanted = items.flatMap(({ row, data, done }) =>
    done.variantId && data.stock !== undefined && (rules.stock === 'set' || done.state === 'added')
      ? [{ row, variantId: done.variantId, stock: data.stock, cost: big(data.cost), done }]
      : [],
  );
  const ids = wanted.map(({ variantId }) => variantId);
  const tracked = new Map(
    (
      await tx.productVariant.findMany({
        where: { id: { in: ids }, product: { trackStock: true } },
        select: { id: true, cost: true },
      })
    ).map(({ id, cost }) => [id, cost]),
  );
  // Locked before the difference is counted: a sale in between would be lost otherwise.
  const items_ = await tx.$queryRaw<{ variantId: string; onHand: number }[]>`
    select "variantId"::text, "onHand" from "StockItem"
    where "warehouseId" = ${warehouse.id}::uuid and "variantId" = any(${ids}::uuid[])
    order by "variantId" for update`;
  const onHand = new Map(items_.map((one) => [one.variantId, one.onHand]));
  let changed = 0;
  for (const { row, variantId, stock, cost, done } of byVariant(wanted)) {
    const seen = onHand.get(variantId) ?? 0;
    if (!tracked.has(variantId) || stock === seen) continue;
    const moved = await moveStock(scope, {
      warehouseId: warehouse.id,
      variantId,
      kind: stock > seen ? 'receive' : 'count',
      quantity: stock - seen,
      unitCost: cost ?? tracked.get(variantId) ?? undefined,
      key: `import:${importId}:${row}`,
    });
    if (!moved) continue;
    changed++;
    if (done.state === 'same') done.state = 'changed';
  }
  return changed;
}

/**
 * One page is one transaction. The job carries only the number of the import; whose rights count is
 * read from the row each time, also when their role has changed meanwhile.
 */
export async function productImportPage(worker: TenantScope, id: string): Promise<boolean> {
  if (worker.actor.type !== 'system' || worker.actor.id !== 'worker')
    throw new AppError('access.denied');
  const { tx } = worker;
  const job = await tx.productImport.findFirst({
    where: { id: z.uuid().parse(id) },
    select: { actorId: true, status: true },
  });
  if (!job || job.status !== 'queued') return true;
  const scope: TenantScope = { ...worker, actor: { type: 'user', id: job.actorId } };
  await operator(scope, true);
  // Again, now that nobody else can be at it.
  const batch = await importOf(scope, job.actorId, id);
  if (batch.status !== 'queued') return true;
  const source = await tx.productImportRow.findMany({
    where: { importId: id, state: 'ready' },
    orderBy: { row: 'asc' },
    take: PAGE,
    select: { id: true, row: true, data: true, problems: true },
  });
  const items: Item[] = source.map(({ id: rowId, row, data }) => ({
    id: rowId,
    row,
    data: productRow.parse(data),
    problems: [],
  }));
  const shop = await known(
    scope,
    id,
    items.map(({ data }) => data),
  );
  const byName = new Map(shop.byName);
  const codes = new Set(shop.codes);
  const { currency } = await shopSetting(scope);
  const work: Work = {
    scope,
    rules: planOf(batch.mapping).rules,
    currency,
    prices: [],
    categories: new Map(),
    importId: id,
  };
  const finished: (Item & { done: Done })[] = [];
  for (const item of items) {
    const decision = decide(item.data, { ...shop, byName, codes });
    let done: Done;
    if (decision.do === 'refuse') {
      item.problems.push(decision.reason);
      done = { state: 'refused' };
    } else if (decision.do === 'update') done = await update(work, item, decision.variant.id);
    else if (decision.do === 'join')
      done = await join(work, item, decision.product, decision.values);
    else {
      const made = await create(work, item);
      const name = nameKey(item.data);
      byName.set(name, [...(byName.get(name) ?? []), made.product]);
      if (item.data.sku) codes.add(item.data.sku);
      done = made.done;
    }
    finished.push({ ...item, done });
  }
  const stock = finished.length ? await count(work, id, finished) : 0;
  const total = { added: 0, changed: 0, same: 0, refused: 0 };
  for (const { done } of finished) total[done.state]++;
  if (finished.length) {
    const before = new Map(source.map((row) => [row.id, productProblems.parse(row.problems)]));
    const records = finished.map(({ id: rowId, row, done, problems }) => ({
      id: rowId,
      state: done.state,
      variantId: done.variantId ?? null,
      problems: [
        ...before.get(rowId)!,
        ...problems.map((reason) => ({ row, column: null, reason })),
      ],
    }));
    await tx.$executeRaw`
      update "ProductImportRow" r set "state" = n."state", "variantId" = n."variantId",
        "problems" = n."problems"
      from jsonb_to_recordset(${JSON.stringify(records)}::jsonb)
        as n("id" uuid, "state" text, "variantId" uuid, "problems" jsonb)
      where r."id" = n."id" and r."importId" = ${id}::uuid and r."state" = 'ready'`;
  }
  const isDone = source.length < PAGE;
  await tx.productImport.updateMany({
    where: { id, version: batch.version },
    data: {
      added: { increment: total.added },
      changed: { increment: total.changed },
      skipped: { increment: total.same + total.refused },
      status: isDone ? 'done' : 'queued',
      version: { increment: 1 },
    },
  });
  await writeAudit(scope, {
    action: 'product.importPage',
    targetType: 'ProductImport',
    targetId: id,
    after: { ...total, stock, prices: work.prices.slice(0, 20) },
  });
  return isDone;
}

/** The rows that were left out, or a value of theirs, for a file that can be corrected. */
export async function productImportErrors(scope: TenantScope, id: string) {
  await startWork(scope, 'data.export');
  const actorId = await operator(scope);
  const batch = await importOf(scope, actorId, id);
  const rows = await scope.tx.productImportRow.findMany({
    where: { importId: id, NOT: { problems: { equals: [] } } },
    orderBy: { row: 'asc' },
    select: { row: true, original: true, problems: true },
  });
  await writeAudit(scope, {
    action: 'product.importErrors',
    targetType: 'ProductImport',
    targetId: id,
    after: { rows: rows.length },
  });
  return {
    headers: batch.headers,
    lines: rows.map(({ row, original, problems }) => ({
      row,
      cells: z.array(z.union([z.string(), z.boolean(), z.number(), z.null()])).parse(original),
      problems: productProblems.parse(problems),
    })),
  };
}

/** For the daily work, like the lines of the customers. */
export async function dropProductLines({ tx }: TenantScope): Promise<number> {
  const now = await databaseNow(tx);
  const { count: gone } = await tx.productImportRow.deleteMany({
    where: {
      batch: {
        status: { not: 'queued' },
        updatedAt: { lt: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000) },
      },
    },
  });
  return gone;
}
