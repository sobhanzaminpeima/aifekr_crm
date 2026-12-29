import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { createGunzip, createGzip } from 'node:zlib';
import { strToU8, ZipDeflate, ZipPassThrough } from 'fflate';
import { z } from 'zod';
import { raiseAlert } from '@/lib/alerts';
import { writeAudit } from '@/lib/audit';
import { decrypt, encrypt } from '@/lib/crypto';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { digestOf, type Transactions } from '@/lib/files/customer';
import type { Store } from '@/lib/files/storage';
import { enqueue } from '@/lib/outbox';
import { currentPlan } from '@/lib/plans/current';
import { ownersOf } from './owners';
import { createBook, openZip } from './sheets';
import { COPIED } from './tables';

const PAGE = 1000;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** An export is only for the next day. The copy before a restore stays as long as a trial week. */
const EXPORT_MS = DAY;
const BEFORE_RESTORE_MS = 30 * DAY;
/** How long the automatic copies stay (docs/SECURITY.md, section 5). Free exports by hand. */
export const COPY_DAYS: Readonly<Record<string, number>> = {
  free: 0,
  basic: 7,
  professional: 30,
  enterprise: 30,
};
/**
 * Files of customers in one export. What is above it stays in the program and is listed. The memory of
 * a worker must hold them several times, so this is not large.
 */
const MAX_FILES_BYTES = 25 * 1024 * 1024;

export type CopyKind = 'daily' | 'before_restore' | 'export';
type Row = Record<string, unknown>;
export type Tables = Record<string, Row[]>;
type Reader = { findMany: (args: object) => Promise<Row[]> };

export const EXPORT_TOPIC = 'pilot.export';
export const exportInput = z.strictObject({ userId: z.uuid() });

// A copy is lines of JSON: first this one, then pages of the tables. So neither making nor reading one
// needs a whole business in the memory, which all businesses share.
const heading = z.object({
  format: z.literal('aifekr-crm.copy.v2'),
  businessId: z.uuid(),
  takenAt: z.iso.datetime(),
});
type Page = { table: string; rows: Row[] };
const pageSchema = z.object({
  table: z.string(),
  rows: z.array(z.record(z.string(), z.unknown())),
});

const keyOf = (businessId: string, id: string) => `${businessId}/copies/${id}`;
const purposeOf = (id: string, kind: string) => `pilot.copy.v1:${kind}:${id}`;

/**
 * Reads everything of one business, page by page, so that no transaction is long and no copy large in
 * the memory. Every table has at least one page, which may be empty. Rows that change meanwhile can be
 * from slightly different moments; the restore compares versions for that reason.
 */
async function* readPages(run: Transactions, signal?: AbortSignal): AsyncGenerator<Page> {
  // Names of the colleagues, so that the ids in the other tables can be read.
  const people = await run((s) =>
    s.tx.membership.findMany({ select: { userId: true, user: { select: { name: true } } } }),
  );
  const names = new Map(people.map(({ userId, user }) => [userId, user.name]));
  for (const [table, rule] of Object.entries(COPIED) as [keyof typeof COPIED, object][]) {
    const { without = [], small } = rule as { without?: readonly string[]; small?: true };
    const omit = Object.fromEntries(without.map((column) => [column, true]));
    const read = (args: object) =>
      run((s) => (s.tx[table] as unknown as Reader).findMany({ omit, ...args }));
    for (let last: string | undefined; ;) {
      signal?.throwIfAborted();
      const rows = small
        ? await read({})
        : await read({
            ...(last && { where: { id: { gt: last } } }),
            orderBy: { id: 'asc' },
            take: PAGE,
          });
      if (table === 'membership')
        for (const row of rows) row.userName = names.get(row.userId as string) ?? null;
      yield { table, rows };
      if (small || rows.length < PAGE) break;
      last = rows.at(-1)!.id as string;
    }
  }
}

const toJson = (value: unknown) =>
  JSON.stringify(value, (_key, item: unknown) => (typeof item === 'bigint' ? `${item}` : item));

const headingOf = (run: Transactions) =>
  run(async (s) => ({
    businessId: s.businessId,
    takenAt: (await databaseNow(s.tx)).toISOString(),
  }));

async function save(
  run: Transactions,
  store: Store,
  kind: CopyKind,
  body: Uint8Array,
  counts: Record<string, number>,
  keepMs: number,
) {
  const id = randomUUID();
  const { box, businessId } = await run(async (s) => ({
    box: await encrypt(s, purposeOf(id, kind), Buffer.from(body).toString('base64')),
    businessId: s.businessId,
  }));
  const bytes = Buffer.from(box);
  await store.ready();
  await store.write(keyOf(businessId, id), bytes);
  return run(async (s) => {
    const now = await databaseNow(s.tx);
    const row = await s.tx.businessCopy.create({
      data: {
        id,
        businessId,
        kind,
        counts,
        bytes: bytes.length,
        digest: digestOf(bytes),
        expiresAt: new Date(now.getTime() + keepMs),
      },
    });
    await writeAudit(s, {
      action: 'business.copy',
      targetType: 'BusinessCopy',
      targetId: id,
      after: { kind, contacts: counts.contact ?? 0 },
    });
    return row;
  });
}

export async function makeCopy(
  run: Transactions,
  store: Store,
  kind: 'daily' | 'before_restore',
  keepMs = BEFORE_RESTORE_MS,
  signal?: AbortSignal,
) {
  const gzip = createGzip();
  const pieces: Buffer[] = [];
  gzip.on('data', (piece: Buffer) => pieces.push(piece));
  const add = async (line: object) => {
    if (!gzip.write(`${toJson(line)}\n`)) await once(gzip, 'drain');
  };
  const counts: Record<string, number> = {};
  await add({ format: 'aifekr-crm.copy.v2', ...(await headingOf(run)) });
  for await (const page of readPages(run, signal)) {
    counts[page.table] = (counts[page.table] ?? 0) + page.rows.length;
    await add(page);
  }
  gzip.end();
  await once(gzip, 'end');
  return save(run, store, kind, Buffer.concat(pieces), counts, keepMs);
}

/** The automatic copy, at most one within 20 hours. null: the plan has none, or it is there. */
export async function dailyCopy(run: Transactions, store: Store, signal?: AbortSignal) {
  const days = await run(async (s) => {
    const keep = COPY_DAYS[(await currentPlan(s)).code] ?? 0;
    const now = await databaseNow(s.tx);
    const createdAt = { gt: new Date(now.getTime() - 20 * HOUR) };
    return keep && !(await s.tx.businessCopy.count({ where: { kind: 'daily', createdAt } }))
      ? keep
      : 0;
  });
  return days ? makeCopy(run, store, 'daily', days * DAY, signal) : null;
}

/** Removes the files of copies whose time is over. The rows stay as the history. */
export async function dropExpired(run: Transactions, store: Store): Promise<number> {
  const rows = await run(async (s) =>
    s.tx.businessCopy.findMany({
      where: { removedAt: null, expiresAt: { lte: await databaseNow(s.tx) } },
      select: { id: true, businessId: true },
      take: 200,
    }),
  );
  for (const { id, businessId } of rows) {
    await store.discard(keyOf(businessId, id));
    await run(async (s) =>
      s.tx.businessCopy.updateMany({
        where: { id },
        data: { removedAt: await databaseNow(s.tx) },
      }),
    );
  }
  return rows.length;
}

/** The bytes of a copy, checked against the digest of the day it was made. */
async function openCopy(run: Transactions, store: Store, id: string, kinds: CopyKind[]) {
  const row = await run(async (s) =>
    s.tx.businessCopy.findFirst({
      where: {
        id: z.uuid().parse(id),
        kind: { in: kinds },
        removedAt: null,
        expiresAt: { gt: await databaseNow(s.tx) },
      },
    }),
  );
  if (!row) throw new AppError('not_found');
  const bytes = await store.read(keyOf(row.businessId, id));
  if (digestOf(bytes) !== row.digest) throw new AppError('copy.damaged');
  const text = await run((s) =>
    decrypt(s, purposeOf(id, row.kind), Buffer.from(bytes).toString('utf8')),
  );
  return { row, body: new Uint8Array(Buffer.from(text, 'base64')) };
}

/** Some tables of a copy, for a restore. The caller has checked who asks. */
export async function readCopy(
  run: Transactions,
  store: Store,
  id: string,
  only: readonly (keyof typeof COPIED)[],
): Promise<Tables> {
  const { row, body } = await openCopy(run, store, id, ['daily', 'before_restore']);
  const tables: Tables = Object.fromEntries(only.map((table) => [table, []]));
  const lines = createInterface({ input: Readable.from([body]).pipe(createGunzip()) });
  let isFirst = true;
  for await (const line of lines) {
    if (isFirst) {
      if (heading.parse(JSON.parse(line)).businessId !== row.businessId)
        throw new AppError('access.denied');
      isFirst = false;
    } else if (only.some((table) => line.startsWith(`{"table":"${table}",`))) {
      const page = pageSchema.parse(JSON.parse(line));
      tables[page.table]!.push(...page.rows);
    }
  }
  return tables;
}

/** Asks for an export. The worker makes it; every owner hears of it at once. */
export async function requestExport(s: TenantScope) {
  const now = await databaseNow(s.tx);
  const slot = Math.floor(now.getTime() / (10 * 60 * 1000));
  await enqueue(s, {
    topic: EXPORT_TOPIC,
    payload: { userId: s.actor.id },
    idempotencyKey: `${s.actor.id}:${slot}`,
  });
  await writeAudit(s, {
    action: 'business.exportAsked',
    targetType: 'Business',
    targetId: s.businessId,
  });
  for (const owner of await ownersOf(s)) await raiseAlert(s, owner, 'export_requested', {});
}

/** Everything as JSON and Excel, with the files that were found clean. */
export async function makeExport(
  run: Transactions,
  store: Store,
  userId: string,
  signal?: AbortSignal,
) {
  const pieces: Uint8Array[] = [];
  const { zip, whole } = openZip((piece) => pieces.push(piece));
  const open = <File extends ZipDeflate | ZipPassThrough>(file: File) => {
    zip.add(file);
    return file;
  };
  // Both grow at the same time. The second one waits, already packed, for the end of the first.
  const json = open(new ZipDeflate('data.json'));
  const excel = open(new ZipPassThrough('data.xlsx'));
  const book = createBook((piece) => excel.push(piece));

  json.push(strToU8(`${toJson(await headingOf(run)).slice(0, -1)},"tables":{`));
  const counts: Record<string, number> = {};
  const files: Row[] = [];
  let sheet: ReturnType<typeof book.sheet> | undefined;
  for await (const { table, rows } of readPages(run, signal)) {
    const isNew = !(table in counts);
    if (isNew) {
      if (sheet) json.push(strToU8('],'));
      sheet?.end();
      sheet = book.sheet(table);
      json.push(strToU8(`"${table}":[`));
    }
    const text = rows.map(toJson);
    if (rows.length > 0) json.push(strToU8((isNew ? '' : ',') + text.join(',')));
    sheet!.add(text.map((row) => JSON.parse(row) as Row));
    counts[table] = (counts[table] ?? 0) + rows.length;
    if (table === 'customerFile') files.push(...rows);
  }
  sheet?.end();
  await book.end();
  excel.push(new Uint8Array(), true);
  json.push(strToU8(']}}'), true);

  let total = 0;
  const missing: string[] = [];
  for (const { id, businessId, status, size, digest, name } of files) {
    if (status !== 'clean') continue;
    signal?.throwIfAborted();
    if (total + Number(size) > MAX_FILES_BYTES) {
      missing.push(String(id));
      continue;
    }
    const bytes = await store.read(`${businessId}/${id}/approved`);
    if (digestOf(bytes) !== digest) missing.push(String(id));
    else {
      const path = `files/${id}-${String(name).replace(/[/\\]/g, '_')}`;
      open(new ZipPassThrough(path)).push(bytes, true);
      total += bytes.length;
    }
  }
  const filesWaitingForScan = files.filter(({ status }) => status !== 'clean').length;
  open(new ZipDeflate('contents.json')).push(
    strToU8(toJson({ counts, filesNotIncluded: missing, filesWaitingForScan })),
    true,
  );
  zip.end();
  await whole;
  const row = await save(run, store, 'export', Buffer.concat(pieces), counts, EXPORT_MS);
  await run((s) => raiseAlert(s, userId, 'export_ready', {}));
  return row;
}

/** The ZIP of an export. The caller has checked the owner and a fresh proof. */
export async function readExport(run: Transactions, store: Store, id: string) {
  const { body } = await openCopy(run, store, id, ['export']);
  await run((s) =>
    writeAudit(s, { action: 'business.exportRead', targetType: 'BusinessCopy', targetId: id }),
  );
  return body;
}
