import { z } from 'zod';
import { writeAudit } from '@/lib/audit';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import {
  CHUNK,
  digestOf,
  discardParts,
  judge,
  type Scanner,
  type Transactions,
} from '@/lib/files/customer';
import type { Store } from '@/lib/files/storage';
import { toLatinDigits } from '@/lib/text/digits';
import { cleanLine } from '@/lib/text/normalize';
import { begin, look } from './common';
import { productRow } from './import-read';

// Pictures of goods. Like the files of customers they wait, locked, until a real scanner has said
// that they are clean. Until then nobody sees them, not even whoever has sent them.

const MAX_BYTES = 8 * 1024 * 1024;
export const MAX_IMAGES = 10;
const NAME = /^[^/\\]+\.(png|jpe?g|webp)$/i;

const picture = z.strictObject({
  productId: z.uuid(),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  size: z.int().positive().max(MAX_BYTES),
  name: z.string().transform(cleanLine).pipe(z.string().max(180).regex(NAME)),
});

const path = (row: { businessId: string; id: string }) => `${row.businessId}/product-${row.id}/`;

/** The same picture of the same product is there once, also after it was removed. */
export async function beginImage(scope: TenantScope, raw: z.input<typeof picture>) {
  await begin(scope, 'product.edit');
  if (scope.actor.type !== 'user') throw new AppError('access.denied');
  const { tx, businessId, actor } = scope;
  const data = picture.parse(raw);
  if (!(await tx.product.count({ where: { id: data.productId } }))) throw new AppError('not_found');
  const count = await tx.productImage.count({
    where: { productId: data.productId, deletedAt: null },
  });
  const old = await tx.productImage.findFirst({
    where: { productId: data.productId, digest: data.digest },
  });
  if (!old || old.deletedAt) if (count >= MAX_IMAGES) throw new AppError('shop.too_many');
  if (old) {
    if (old.size !== data.size) throw new AppError('crm.conflict');
    if (!old.deletedAt) return old;
    return tx.productImage.update({
      where: { id: old.id },
      data: { deletedAt: null, position: count, version: { increment: 1 } },
    });
  }
  const row = await tx.productImage.create({
    data: { ...data, businessId, actorId: actor.id, position: count },
  });
  await writeAudit(scope, {
    action: 'product.image',
    targetType: 'ProductImage',
    targetId: row.id,
    after: { size: row.size, productId: row.productId },
  });
  return row;
}

/** Only whoever has begun a picture sends its parts. */
async function mine(scope: TenantScope, id: string) {
  await begin(scope, 'product.edit');
  const row = await scope.tx.productImage.findFirst({
    where: { id: z.uuid().parse(id), actorId: scope.actor.id, deletedAt: null },
  });
  if (!row) throw new AppError('not_found');
  return row;
}

export async function sendImagePart(
  run: Transactions,
  store: Store,
  { id, offset, part }: { id: string; offset: number; part: Uint8Array },
): Promise<number> {
  const row = await run((scope) => mine(scope, id));
  if (
    row.status !== 'uploading' ||
    offset !== row.received ||
    part.length !== Math.min(CHUNK, row.size - offset)
  )
    throw new AppError('crm.conflict');
  await store.write(path(row) + offset, part);
  const received = offset + part.length;
  await run(async (scope) => {
    await mine(scope, id);
    const { count } = await scope.tx.productImage.updateMany({
      where: { id, version: row.version },
      data: {
        received,
        status: received === row.size ? 'locked' : 'uploading',
        version: { increment: 1 },
      },
    });
    if (!count) throw new AppError('crm.conflict');
  });
  return received;
}

export async function scanImage(run: Transactions, store: Store, id: string, scanner?: Scanner) {
  const row = await run((scope) => mine(scope, id));
  if (row.status !== 'locked') return row.status;
  const status = await judge(
    store,
    path(row),
    row,
    { kinds: ['image'], maxBytes: MAX_BYTES },
    scanner,
  );
  if (status === 'locked') return status;
  await run(async (scope) => {
    const { count } = await scope.tx.productImage.updateMany({
      where: { id, status: 'locked', version: row.version },
      data: { status, version: { increment: 1 } },
    });
    if (!count) throw new AppError('crm.conflict');
    await writeAudit(scope, {
      action: 'product.imageScan',
      targetType: 'ProductImage',
      targetId: id,
      before: { status: 'locked' },
      after: { status },
    });
  });
  await discardParts(store, path(row), row.size);
  return status;
}

/** The first picture is the one that a list shows. */
export async function removeImage(scope: TenantScope, id: string): Promise<void> {
  await begin(scope, 'product.edit');
  const { tx } = scope;
  const { count } = await tx.productImage.updateMany({
    where: { id: z.uuid().parse(id), deletedAt: null },
    data: { deletedAt: await databaseNow(tx), version: { increment: 1 } },
  });
  if (!count) throw new AppError('not_found');
  await writeAudit(scope, {
    action: 'product.imageRemove',
    targetType: 'ProductImage',
    targetId: id,
  });
}

/** Only what a scanner has found clean. */
export async function readImage(run: Transactions, store: Store, id: string) {
  const row = await run(async (scope) => {
    await look(scope, 'product.view');
    return scope.tx.productImage.findFirst({
      where: { id: z.uuid().parse(id), status: 'clean', deletedAt: null },
    });
  });
  if (!row) throw new AppError('not_found');
  const bytes = await store.download(path(row) + 'approved');
  if (digestOf(bytes) !== row.digest) throw new AppError('not_found');
  return { name: row.name, bytes };
}

const stem = (name: string) =>
  toLatinDigits(cleanLine(name))
    .replace(/\.[a-z]{3,4}$/i, '')
    .toUpperCase();
/**
 * Whose picture is this file? «P1001.jpg» and «P1001 (2).jpg» belong to the product with that code
 * or barcode; an import may also name the file of each row in a column.
 */
export async function matchImages(
  scope: TenantScope,
  { names, importId }: { names: string[]; importId?: string },
) {
  await look(scope, 'product.edit');
  const { tx } = scope;
  const files = z.array(z.string().max(300)).max(200).parse(names);
  const stems = [
    ...new Set(files.flatMap((name) => [stem(name), stem(name).replace(/[ _-]*\(?\d\)?$/, '')])),
  ].filter(Boolean);
  const select = { sku: true, barcode: true, product: { select: { id: true, name: true } } };
  const variants = await tx.productVariant.findMany({
    where: { OR: [{ sku: { in: stems } }, { barcode: { in: stems } }] },
    select,
  });
  const found = new Map<string, { id: string; name: string }>();
  for (const { sku, barcode, product } of variants) {
    if (barcode) found.set(barcode, product);
    found.set(sku, product);
  }
  if (importId) {
    const rows = await tx.productImportRow.findMany({
      where: {
        importId: z.uuid().parse(importId),
        batch: { actorId: scope.actor.id },
        variantId: { not: null },
      },
      select: { data: true, variant: { select: { product: select.product } } },
    });
    for (const { data, variant } of rows) {
      const image = productRow.safeParse(data).data?.image;
      // Several files in one cell, or the address where the old shop had them: the name counts.
      for (const one of image?.split(/[,;|\u060c\u061b]/) ?? [])
        if (variant) found.set(stem(one.split(/[/\\]/).at(-1) ?? ''), variant.product);
    }
  }
  return files.map((name) => {
    const product = NAME.test(cleanLine(name))
      ? (found.get(stem(name)) ?? found.get(stem(name).replace(/[ _-]*\(?\d\)?$/, '')))
      : undefined;
    return { file: name, productId: product?.id ?? null, product: product?.name ?? null };
  });
}
