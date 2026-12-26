import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Store } from '@/lib/files/storage';
import { bufferStream } from './base';
import { NAME, nameOf, sortOut } from './keep';
import type { Copies } from './settings';
import { partSchema, seal, unseal, writeParts, readParts, sha256, CopyError } from './streams';

/** One file of a business: where it was, where its copy is, and what it must be again. */
const entrySchema = z.object({
  key: z.string(),
  id: z.string(),
  sha256: z.hash('sha256').nullable(),
});
export type FileEntry = z.infer<typeof entrySchema>;
const listSchema = z.object({
  name: z.string().regex(NAME),
  /** Which copies this list needs. The names of the files themselves are only in the sealed part. */
  ids: z.array(z.string()),
  parts: z.array(partSchema),
});

const listKey = (name: string) => `files/lists/${name}.json`;
const objectKey = (id: string) => `files/objects/${id}`;
/** Another content under the same name is another copy, so an overwritten file can come back. */
const idOf = (file: { key: string; bytes: number; tag: string }) =>
  createHash('sha256')
    .update(JSON.stringify([file.key, file.bytes, file.tag]))
    .digest('hex');

export async function fileListsIn(vault: Store): Promise<string[]> {
  const keys = await vault.list('files/lists/');
  return keys
    .flatMap((key) => /^files\/lists\/([^/.]+)\.json$/.exec(key)?.[1] ?? [])
    .filter((name) => NAME.test(name))
    .toSorted();
}
const readList = async (vault: Store, name: string) =>
  listSchema.parse(JSON.parse(Buffer.from(await vault.read(listKey(name))).toString()));

async function sealed(copies: Copies, data: Uint8Array): Promise<Buffer> {
  const pieces: Buffer[] = [];
  for await (const piece of seal(bufferStream(data), copies.recipient))
    pieces.push(piece as Buffer);
  return Buffer.concat(pieces);
}

/** Somebody removed it between the list and now. Every other error is one. */
const isGone = (error: unknown) =>
  error instanceof Error && ['NoSuchKey', 'NotFound'].includes(error.name);

/**
 * Copies what is new since the last time, and writes down which files there are now. One that cannot be
 * read does not stop the others, but `unread` says that the copy is not whole.
 */
export async function copyFiles(copies: Copies, signal: AbortSignal) {
  const { vault, files, log } = copies;
  const known = new Set(await vault.list('files/objects/'));
  const now = await files.details('');
  const entries: FileEntry[] = [];
  let copied = 0;
  let unread = 0;
  let bytes = 0;
  for (const file of now) {
    signal.throwIfAborted();
    const id = idOf(file);
    let digest: string | null = null;
    if (!known.has(objectKey(id))) {
      const data = await files.read(file.key).catch((err: unknown) => {
        if (!isGone(err)) {
          unread += 1;
          log.error({ err }, 'a file of a business cannot be read');
        }
        return null;
      });
      if (!data) continue;
      digest = sha256(data);
      await vault.write(objectKey(id), await sealed(copies, data));
      copied += 1;
      bytes += data.length;
    }
    entries.push({ key: file.key, id, sha256: digest });
  }
  const name = nameOf(new Date());
  const parts = await writeParts(
    vault,
    `files/lists/${name}`,
    seal(bufferStream(Buffer.from(JSON.stringify(entries))), copies.recipient),
  );
  const list = { name, ids: entries.map(({ id }) => id), parts };
  await vault.write(listKey(name), Buffer.from(JSON.stringify(list)));
  return { name, count: entries.length, copied, bytes, unread };
}

/** Keeps one list for each day, and removes files that no list names any more. */
export async function dropOldFiles({ vault }: Copies, now = new Date()): Promise<number> {
  const names = await fileListsIn(vault);
  const lastOfDay = new Map(names.map((name) => [name.slice(0, 8), name]));
  const { keep } = sortOut([...lastOfDay.values()], now);
  const drop = names.filter((name) => !keep.includes(name));
  const needed = new Set<string>();
  for (const name of keep)
    for (const id of (await readList(vault, name)).ids) needed.add(objectKey(id));
  const lists = await vault.list('files/lists/');
  const keys = lists.filter((key) => drop.some((name) => key.startsWith(`files/lists/${name}`)));
  // A copy that is being made at this moment is in no list yet.
  for (const { key, at } of await vault.details('files/objects/')) {
    if (!needed.has(key) && now.getTime() - at.getTime() > 24 * 60 * 60 * 1000) keys.push(key);
  }
  for (const key of keys) await vault.discard(key);
  return keys.length;
}

/** The files as they were at one list. Needs the secret key. */
export async function openFileList(vault: Store, name: string, keyFile: string) {
  const { parts } = await readList(vault, name);
  const pieces: Buffer[] = [];
  for await (const piece of unseal(readParts(vault, `files/lists/${name}`, parts), keyFile)) {
    pieces.push(piece as Buffer);
  }
  return z.array(entrySchema).parse(JSON.parse(Buffer.concat(pieces).toString()));
}
export async function openFile(vault: Store, entry: FileEntry, keyFile: string): Promise<Buffer> {
  const box = await vault.read(objectKey(entry.id)).catch((cause: unknown) => {
    throw new CopyError('missing', 'a file', { cause });
  });
  const pieces: Buffer[] = [];
  for await (const piece of unseal(bufferStream(box), keyFile)) pieces.push(piece as Buffer);
  const data = Buffer.concat(pieces);
  if (entry.sha256 && sha256(data) !== entry.sha256) throw new CopyError('checksum', 'a file');
  return data;
}
