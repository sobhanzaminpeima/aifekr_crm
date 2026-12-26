import { createHash } from 'node:crypto';
import { z } from 'zod';
import { authorize } from '@/lib/access';
import { onlyAllowed, limitTo } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import { customerForWork } from '@/lib/crm/sales';
import type { Need, TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { startWork } from '@/lib/staff/work';
import { cleanLine } from '@/lib/text/normalize';
import { checkFile } from './check';
import type { Store } from './storage';

export const CHUNK = 512 * 1024;
const maxBytes = 20 * 1024 * 1024;
export const digestOf = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
export type Transactions = <T>(run: (s: TenantScope) => Promise<T>, need?: Need) => Promise<T>;
export type Scanner = (bytes: Uint8Array) => Promise<'clean' | 'blocked'>;
const meta = z.strictObject({
  contactId: z.uuid(),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  size: z.int().positive().max(maxBytes),
  name: z
    .string()
    .transform(cleanLine)
    .pipe(
      z
        .string()
        .max(180)
        .regex(/^[^/\\]+\.(pdf|png|jpe?g|webp)$/i),
    ),
});

async function editable(s: TenantScope, id: string) {
  const { grant } = await startWork(s, 'customer.edit');
  onlyAllowed(grant, await customerForWork(s, id));
  if (s.actor.type !== 'user') throw new AppError('access.denied');
}
export async function beginFile(s: TenantScope, raw: z.input<typeof meta>) {
  const data = meta.parse(raw);
  await editable(s, data.contactId);
  const {
    businessId,
    tx,
    actor: { id: actorId },
  } = s;
  const old = await tx.customerFile.findFirst({
    where: { actorId, contactId: data.contactId, digest: data.digest, deletedAt: null },
  });
  if (old) {
    if (old.size !== data.size || old.name !== data.name) throw new AppError('crm.conflict');
    return old;
  }
  const row = await tx.customerFile.create({ data: { ...data, businessId, actorId } });
  await writeAudit(s, {
    action: 'contact.fileStart',
    targetType: 'CustomerFile',
    targetId: row.id,
    after: { size: row.size, contactId: row.contactId },
  });
  return row;
}
async function owned(s: TenantScope, id: string) {
  const row = await s.tx.customerFile.findFirst({
    where: { id: z.uuid().parse(id), actorId: s.actor.id, deletedAt: null },
  });
  if (!row) throw new AppError('not_found');
  await editable(s, row.contactId);
  return row;
}
const path = (row: { businessId: string; id: string }) => row.businessId + '/' + row.id + '/';
export async function sendChunk(
  run: Transactions,
  store: Store,
  id: string,
  offset: number,
  part: Uint8Array,
) {
  const row = await run((s) => owned(s, id));
  if (
    row.status !== 'uploading' ||
    offset !== row.received ||
    part.length !== Math.min(CHUNK, row.size - offset)
  )
    throw new AppError('crm.conflict');
  await store.write(path(row) + offset, part);
  return run(async (s) => {
    const current = await owned(s, id);
    if (current.version !== row.version) throw new AppError('crm.conflict');
    const received = offset + part.length;
    const changed = await s.tx.customerFile.updateMany({
      where: { id, version: row.version },
      data: {
        received,
        status: received === row.size ? 'locked' : 'uploading',
        version: { increment: 1 },
      },
    });
    if (!changed.count) throw new AppError('crm.conflict');
    await writeAudit(s, {
      action: 'contact.filePart',
      targetType: 'CustomerFile',
      targetId: id,
      before: { received: offset },
      after: { received },
    });
    return received;
  });
}

export async function scanFile(run: Transactions, store: Store, id: string, scanner?: Scanner) {
  const row = await run((s) => owned(s, id));
  if (row.status !== 'locked') return row.status;
  const pieces: Uint8Array[] = [];
  for (let at = 0; at < row.size; at += CHUNK) pieces.push(await store.read(path(row) + at));
  const bytes = Buffer.concat(pieces);
  const valid =
    bytes.length === row.size &&
    digestOf(bytes) === row.digest &&
    !(await checkFile(new File([bytes], row.name), { kinds: ['image', 'pdf'], maxBytes }));
  if (valid && !scanner) return 'locked';
  const status = valid && scanner && (await scanner(bytes)) === 'clean' ? 'clean' : 'blocked';
  if (status === 'clean') await store.write(path(row) + 'approved', bytes);
  await run(async (s) => {
    await owned(s, id);
    const changed = await s.tx.customerFile.updateMany({
      where: { id, status: 'locked', version: row.version },
      data: { status, version: { increment: 1 } },
    });
    if (!changed.count) throw new AppError('crm.conflict');
    await writeAudit(s, {
      action: 'contact.fileScan',
      targetType: 'CustomerFile',
      targetId: id,
      before: { status: 'locked' },
      after: { status },
    });
  });
  for (let at = 0; at < row.size; at += CHUNK) await store.discard(path(row) + at);
  return status;
}

async function readableRoot(s: TenantScope, id: string) {
  const grant = await authorize(s, 'customer.view');
  const row = await s.tx.contact.findFirst({
    where: { ...limitTo(grant), id, deletedAt: null },
    select: { mergedIntoId: true },
  });
  if (!row) throw new AppError('not_found');
  return customerForWork(s, row.mergedIntoId ?? id);
}
export async function customerFiles(s: TenantScope, contactId: string) {
  await customerForWork(s, contactId);
  return s.tx.customerFile.findMany({
    where: {
      contact: {
        ...limitTo(await authorize(s, 'customer.view')),
        deletedAt: null,
        OR: [{ id: contactId }, { mergedIntoId: contactId }],
      },
      deletedAt: null,
      OR: [{ actorId: s.actor.id }, { status: 'clean' }],
    },
    select: { id: true, name: true, size: true, status: true, received: true },
    orderBy: { id: 'desc' },
    take: 50,
  });
}
export async function downloadFile(run: Transactions, store: Store, id: string) {
  const row = await run(async (s) => {
    await authorize(s, 'customer.view');
    const file = await s.tx.customerFile.findFirst({
      where: { id: z.uuid().parse(id), status: 'clean', deletedAt: null },
    });
    if (!file) throw new AppError('not_found');
    await readableRoot(s, file.contactId);
    await writeAudit(s, { action: 'contact.fileRead', targetType: 'CustomerFile', targetId: id });
    return file;
  });
  const bytes = await store.download(path(row) + 'approved');
  if (digestOf(bytes) !== row.digest) throw new AppError('not_found');
  return { name: row.name, bytes };
}
