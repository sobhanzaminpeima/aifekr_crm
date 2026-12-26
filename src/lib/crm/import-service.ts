import { messagesOf } from '@/messages';
import { z } from 'zod';
import { authorize } from '@/lib/access';
import { writeAudit } from '@/lib/audit';
import { type TenantScope, databaseNow } from '@/lib/db';
import { requireRoomForCustomers } from '@/lib/plans/limits';
import { AppError } from '@/lib/errors';
import { enqueue } from '@/lib/outbox';
import { startWork } from '@/lib/staff/work';
import { searchText } from '@/lib/text/normalize';
import { imported, problemsSchema, type ImportPreview } from './prepare-import';

export const IMPORT_TOPIC = 'customer.import';
export const choice = z.enum(['skip', 'keep']);
export type Policy = z.output<typeof choice>;

async function operator(scope: TenantScope, write = false) {
  if (write) await startWork(scope, 'data.import');
  else await authorize(scope, 'data.import');
  await authorize(scope, 'customer.view');
  await authorize(scope, 'customer.edit');
  await authorize(scope, 'customer.contact_details');
  if (scope.actor.type !== 'user') throw new AppError('access.denied');
  return scope.actor.id;
}
const printable = (value: unknown) => JSON.stringify(value).replace(/\\u0000/g, '\\ufffd');

export async function savePreview(
  scope: TenantScope,
  branchId: string,
  policy: Policy,
  preview: ImportPreview,
) {
  const actorId = await operator(scope, true);
  const { businessId, tx } = scope;
  if (preview.questions.length) throw new AppError('import.questions');
  if (!preview.lines.length) throw new AppError('import.file_empty');
  if (preview.lines.length > 100000) throw new AppError('import.too_many_rows');
  const branch = await tx.branch.findFirst({
    where: { id: z.uuid().parse(branchId), deletedAt: null },
    select: { id: true },
  });
  if (!branch) throw new AppError('not_found');
  const batch = await tx.contactImport.create({
    data: {
      businessId,
      actorId,
      branchId,
      policy: choice.parse(policy),
      mapping: JSON.parse(printable({ ...preview.mapping, excludedRows: preview.skipped })),
      headers: preview.headers.map((s) => s.replaceAll('\0', '\ufffd')),
      total: preview.lines.length,
      skipped: 0,
    },
    select: { id: true, version: true },
  });
  const records = preview.lines.map(({ data, original, row, problems }) => ({
    row,
    original,
    problems: problemsSchema.parse(problems),
    data: data ? imported.parse(data) : {},
    state: data ? 'ready' : 'invalid',
  }));
  const values = printable(records);
  if (Buffer.byteLength(values) > 32 * 1024 * 1024) throw new AppError('import.file_too_large');
  await tx.$executeRaw`insert into "ContactImportRow" ("businessId","importId","row","data","original","problems","state")
 select ${businessId}::uuid,${batch.id}::uuid,r.* from jsonb_to_recordset(${values}::jsonb) as r("row" integer, "data" jsonb,"original" jsonb,"problems" jsonb,"state" text)`;
  await writeAudit(scope, {
    action: 'contact.preview',
    targetType: 'ContactImport',
    targetId: batch.id,
    after: { policy, rows: records.length, branchId },
  });
  return batch;
}

export async function importById(scope: TenantScope, id: string) {
  const actorId = await operator(scope);
  const result = await scope.tx.contactImport.findFirst({
    where: { id: z.uuid().parse(id), actorId },
  });
  if (!result) throw new AppError('not_found');
  return result;
}

export async function recentImports(scope: TenantScope) {
  const actorId = await operator(scope);
  return scope.tx.contactImport.findMany({ where: { actorId }, orderBy: { id: 'desc' }, take: 20 });
}

/** So long can an import be taken back. Then its lines, with the private data in them, are removed. */
export const IMPORT_DAYS = 30;

/** Has the background work given up? Then a person of the platform must look at it. */
export async function importStopped({ tx }: TenantScope, id: string): Promise<boolean> {
  return (
    (await tx.outboxEvent.count({
      where: { topic: IMPORT_TOPIC, idempotencyKey: id, status: 'dead' },
    })) > 0
  );
}

/** For the daily work. An import that still waits for its turn keeps its lines. */
export async function dropImportLines({ tx }: TenantScope): Promise<number> {
  const now = await databaseNow(tx);
  const { count } = await tx.contactImportRow.deleteMany({
    where: {
      batch: {
        status: { not: 'queued' },
        updatedAt: { lt: new Date(now.getTime() - IMPORT_DAYS * 24 * 60 * 60 * 1000) },
      },
    },
  });
  return count;
}

export async function requestImport(
  scope: TenantScope,
  id: string,
  version: number,
  confirmed: boolean,
) {
  if (confirmed !== true) throw new AppError('access.denied');
  const actorId = await operator(scope, true);
  const batch = await importById(scope, id);
  if (batch.version !== version || batch.status !== 'preview') throw new AppError('crm.conflict');
  await requireRoomForCustomers(
    scope,
    await scope.tx.contactImportRow.count({ where: { importId: id, state: 'ready' } }),
  );
  const changed = await scope.tx.contactImport.updateMany({
    where: { id, version, actorId, status: 'preview' },
    data: { version: { increment: 1 }, status: 'queued' },
  });
  if (changed.count !== 1) throw new AppError('crm.conflict');
  await enqueue(scope, { topic: IMPORT_TOPIC, idempotencyKey: id, payload: { id } });
  await writeAudit(scope, {
    action: 'contact.requestImport',
    targetType: 'ContactImport',
    targetId: id,
    before: { status: 'preview' },
    after: { status: 'queued' },
  });
}

// Each page is a transaction. The job only carries a batch id. Always read the
// initiating member from the locked batch, including on retries or role changes.
export async function importPage(worker: TenantScope, id: string) {
  if (worker.actor.type !== 'system' || worker.actor.id !== 'worker')
    throw new AppError('access.denied');
  const { tx, businessId } = worker;
  const job = await tx.contactImport.findFirst({
    where: { id: z.uuid().parse(id) },
    select: { actorId: true, status: true },
  });
  if (!job || job.status !== 'queued') return true;
  const scope: TenantScope = { ...worker, actor: { type: 'user', id: job.actorId } };
  await operator(scope, true);
  const batch = await importById(scope, id);
  if (batch.status !== 'queued') return true;
  const { branchId, actorId: ownerId } = batch;
  if (!(await tx.branch.count({ where: { id: branchId, deletedAt: null } })))
    throw new AppError('not_found');
  const source = await tx.contactImportRow.findMany({
    where: { importId: id, state: 'ready' },
    orderBy: { row: 'asc' },
    take: 500,
    select: { id: true, data: true },
  });
  const pending = source.map((r) => ({ id: r.id, ...imported.parse(r.data) }));
  const lookup = [...new Set(pending.flatMap((r) => [...r.phones, ...r.emails]))];
  const seen = new Set<string>();
  if (batch.policy === 'skip' && lookup.length) {
    const matches = await tx.contactIdentity.findMany({
      where: {
        deletedAt: null,
        value: { in: lookup },
        channel: { in: ['phone', 'email'] },
        contact: { deletedAt: null },
      },
      select: { value: true },
    });
    for (const row of matches) seen.add(row.value);
  }
  const skipped: string[] = [];
  const { region } = await tx.business.findUniqueOrThrow({
    where: { id: businessId },
    select: { region: true },
  });
  const labels = messagesOf[region === 'iran' ? 'fa' : 'en'].crm.columns;
  /** The columns without a field of their own stay readable: as a note, one line for each. */
  const noteOf = ({ note, details }: (typeof pending)[number]) => {
    const lines = Object.entries(details ?? {}).map(
      ([name, value]) => `${labels[name as keyof typeof labels]}: ${value}`,
    );
    return [note, lines.join('\n').slice(0, 4000)].filter((text): text is string => !!text?.trim());
  };
  const rows = pending.filter((row) => {
    const keys = [...row.emails, ...row.phones];
    if (batch.policy === 'skip' && keys.some((k) => seen.has(k))) {
      skipped.push(row.id);
      return false;
    }
    for (const k of keys) seen.add(k);
    return true;
  });
  if (rows.length) {
    await tx.contact.createMany({
      data: rows.map(({ id, name, kind, tags }) => ({
        businessId,
        id,
        branchId,
        ownerId,
        name,
        kind,
        tags,
        searchName: searchText(name),
        source: 'import',
      })),
    });
    const links = rows.flatMap(({ id: contactId, phones, emails }) => [
      ...phones.map((value) => ({ businessId, contactId, value, channel: 'phone' })),
      ...emails.map((value) => ({ businessId, contactId, value, channel: 'email' })),
    ]);
    if (links.length) await tx.contactIdentity.createMany({ data: links });
    await tx.contactActivity.createMany({
      data: rows.flatMap((r) => [
        { businessId, contactId: r.id, actorId: ownerId, action: 'create', note: null },
        ...noteOf(r).map((note) => ({
          businessId,
          contactId: r.id,
          actorId: ownerId,
          action: 'note',
          note,
        })),
      ]),
    });
    await tx.$executeRaw`update "ContactImportRow" set "contactId"="id",state='added' where "importId"=${id}::uuid and id=any(${rows.map((r) => r.id)}::uuid[]) and state='ready'`;
  }
  if (skipped.length)
    await tx.contactImportRow.updateMany({
      where: { importId: id, id: { in: skipped } },
      data: { state: 'duplicate' },
    });
  const done = source.length < 500;
  const status = done ? 'done' : 'queued';
  await tx.contactImport.updateMany({
    where: { id, version: batch.version },
    data: {
      added: { increment: rows.length },
      skipped: { increment: skipped.length },
      status,
      version: { increment: 1 },
    },
  });
  await writeAudit(scope, {
    action: 'contact.importPage',
    targetType: 'ContactImport',
    targetId: id,
    before: { added: batch.added, skipped: batch.skipped },
    after: { added: batch.added + rows.length, skipped: batch.skipped + skipped.length, status },
  });
  return done;
}

const UNDO_PAGE = 1000;
export async function undoImport(
  scope: TenantScope,
  id: string,
  version: number,
  confirmed: boolean,
) {
  if (confirmed !== true) throw new AppError('access.denied');
  await operator(scope, true);
  await authorize(scope, 'customer.delete');
  const { tx } = scope;
  const batch = await importById(scope, id);
  if (batch.status !== 'done' || batch.version !== version) throw new AppError('crm.conflict');
  const added = await tx.$queryRaw<{ id: string; activities: number }[]>`
    select "contactId"::text as id, 1 + (case when data?'note' then 1 else 0 end)
      + (case when coalesce(data->'details','{}'::jsonb)<>'{}'::jsonb then 1 else 0 end) as activities
    from "ContactImportRow" where "importId"=${id}::uuid and state='added' order by "row"`;
  const now = await databaseNow(tx);
  let count = 0;
  // Page by page, with the ids themselves. Right after an import the database does not know yet how
  // many rows it has, and one join of the two tables then compared every row with every other one.
  for (let at = 0; at < added.length; at += UNDO_PAGE) {
    const page = added.slice(at, at + UNDO_PAGE);
    const ids = page.map((row) => row.id);
    // No partial undo. Later edits, merge links, new notes and business work
    // require reconciliation before an import can be removed.
    const [work] = await tx.$queryRaw<{ blocked: boolean }[]>`select
      exists(select from "Deal" where "contactId"=any(${ids}::uuid[])) or
      exists(select from "Task" where "contactId"=any(${ids}::uuid[])) or
      exists(select from "CustomerEntry" where "contactId"=any(${ids}::uuid[])) or
      exists(select from "CustomerFile" where "contactId"=any(${ids}::uuid[])) or
      exists(select from "Contact" where "companyId"=any(${ids}::uuid[])) as blocked`;
    const seen = await tx.contactActivity.groupBy({
      by: ['contactId'],
      where: { contactId: { in: ids } },
      _count: true,
    });
    const activities = new Map(seen.map((row) => [row.contactId, row._count]));
    if (work?.blocked || page.some((row) => activities.get(row.id) !== row.activities))
      throw new AppError('crm.conflict');
    count += await tx.$executeRaw`update "Contact"
      set "deletedAt"=${now},"updatedAt"=${now},version=version+1
      where id=any(${ids}::uuid[]) and version=1 and "deletedAt" is null and "mergedIntoId" is null`;
  }
  if (count !== batch.added) throw new AppError('crm.conflict');
  await tx.$executeRaw`insert into "ContactActivity" ("businessId","contactId","actorId",action)
 select "businessId","contactId",${scope.actor.id}::text,'archive' from "ContactImportRow" where "importId"=${id}::uuid and state='added'`;
  await tx.contactImport.updateMany({
    where: { id, version },
    data: { status: 'undone', version: { increment: 1 } },
  });
  await writeAudit(scope, {
    action: 'contact.undoImport',
    targetType: 'ContactImport',
    targetId: id,
    before: { status: 'done' },
    after: { status: 'undone', archived: count },
  });
}

export async function importErrors(scope: TenantScope, id: string) {
  await startWork(scope, 'data.export');
  const batch = await importById(scope, id);
  const rows = await scope.tx.contactImportRow.findMany({
    where: { importId: id, NOT: { problems: { equals: [] } } },
    orderBy: { row: 'asc' },
    select: { row: true, original: true, problems: true },
  });
  const lines = rows.map(({ row, original, problems }) => ({
    row,
    cells: z.array(z.union([z.string(), z.boolean(), z.number(), z.null()])).parse(original),
    problems: problemsSchema.parse(problems),
  }));
  await writeAudit(scope, {
    action: 'contact.importErrors',
    targetType: 'ContactImport',
    targetId: id,
    after: { rows: lines.length },
  });
  return { headers: batch.headers, lines };
}
