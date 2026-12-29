import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Prisma } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { checkFile } from '@/lib/files/check';
import type { Store } from '@/lib/files/storage';
import { cleanLine, cleanText } from '@/lib/text/normalize';
import { FILE_LIMITS, MAX_TEXT } from './limits';

// Conversations between us, a reseller and a business. The policies of the database decide which ones
// a side sees, and a trigger writes the side of a message. This file is the same for all three.

export type TalkClient = Pick<
  Prisma.TransactionClient,
  'partnerThread' | 'partnerMessage' | 'partnerFile'
>;
/** null and a business: between that business and us. A reseller and null: between it and us. */
export type Ends = { resellerId: string | null; forBusinessId: string | null };
export type Author = { id: string; name: string };
type Side = 'us' | 'them';

const MAX_SUBJECT = 100;
const PAGE = 30;
const isId = (id: string | undefined): id is string => z.uuid().safeParse(id).success;

function checkText(typed: string): string {
  const text = cleanText(typed);
  if (text.length < 1 || text.length > MAX_TEXT) throw new AppError('talk.text');
  return text;
}
export function checkSubject(typed: string): string {
  const subject = cleanLine(typed);
  if (subject.length < 2 || subject.length > MAX_SUBJECT) throw new AppError('talk.subject');
  return subject;
}

/** One page of conversations, the one with the newest message first. `mine`: how my messages are marked. */
export async function listThreads(
  tx: TalkClient,
  where: Prisma.PartnerThreadWhereInput,
  mine: Side,
  before?: string,
) {
  const last = isId(before)
    ? await tx.partnerThread.findUnique({ where: { id: before }, select: { lastAt: true } })
    : null;
  const rows = await tx.partnerThread.findMany({
    where: { AND: [where, last ? { lastAt: { lt: last.lastAt } } : {}] },
    orderBy: [{ lastAt: 'desc' }, { id: 'desc' }],
    take: PAGE + 1,
  });
  const shown = rows.slice(0, PAGE);
  const unread = await tx.partnerMessage.groupBy({
    by: ['threadId'],
    where: { threadId: { in: shown.map(({ id }) => id) }, readAt: null, side: { not: mine } },
    _count: true,
  });
  return {
    rows: shown.map((row) => ({
      ...row,
      isMyTurn: row.status === 'open' && row.lastSide !== mine,
      unread: unread.find(({ threadId }) => threadId === row.id)?._count ?? 0,
    })),
    next: rows.length > PAGE ? shown.at(-1)!.id : null,
  };
}
export type ThreadRow = Awaited<ReturnType<typeof listThreads>>['rows'][number];

/** One conversation. Seeing it marks what the other side wrote as read, unless `quiet`. */
export async function readThread(tx: TalkClient, id: string, mine: Side, quiet = false) {
  const thread = isId(id) ? await tx.partnerThread.findUnique({ where: { id } }) : null;
  if (!thread) throw new AppError('not_found');
  if (!quiet)
    await tx.partnerMessage.updateMany({
      where: { threadId: id, readAt: null, side: { not: mine } },
      data: { readAt: new Date() },
    });
  const messages = await tx.partnerMessage.findMany({
    where: { threadId: id },
    orderBy: { id: 'desc' },
    take: 200,
    include: { file: { select: { id: true, name: true, state: true } } },
  });
  return { thread, messages: messages.toReversed() };
}
export type ThreadPage = Awaited<ReturnType<typeof readThread>>;

export type NewFile = {
  name: string;
  type: string;
  size: number;
  hash: string;
  storageKey: string;
};
/**
 * Checks a file and puts it into the storage, before the transaction of the message. It stays locked
 * until a real scanner has looked at it, and there is none now, so nobody can open it yet.
 */
export async function storeFile(store: Store, file: File): Promise<NewFile> {
  const problem = await checkFile(file, FILE_LIMITS);
  if (problem) throw new AppError('talk.file');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const storageKey = `talk/${crypto.randomUUID()}`;
  await store.ready();
  await store.write(storageKey, bytes);
  return {
    name: cleanLine(file.name).slice(0, 180),
    type: file.type || 'application/octet-stream',
    size: bytes.length,
    hash: createHash('sha256').update(bytes).digest('hex'),
    storageKey,
  };
}

/** The message of a form, with its file already in the storage. */
export async function messageOf(data: FormData, store: () => Store) {
  const typed = data.get('text');
  const file = data.get('file');
  const text = checkText(typeof typed === 'string' ? typed : '');
  const isFile = file instanceof File && (file.size > 0 || file.name !== '');
  return { text, file: isFile ? await storeFile(store(), file) : null };
}

type Message = { text: string; file?: NewFile | null; mailingId?: string };
async function add(
  tx: TalkClient,
  thread: Ends & { id: string },
  author: Author,
  { text, file, mailingId }: Message,
) {
  const { resellerId, forBusinessId } = thread;
  const kept =
    file && (await tx.partnerFile.create({ data: { ...file, resellerId, forBusinessId } }));
  const { side } = await tx.partnerMessage.create({
    data: {
      threadId: thread.id,
      resellerId,
      forBusinessId,
      side: 'them',
      authorId: author.id,
      authorName: author.name,
      text: checkText(text),
      fileId: kept?.id,
      mailingId,
    },
    select: { side: true },
  });
  await tx.partnerThread.updateMany({
    where: { id: thread.id },
    data: { lastSide: side, lastAt: new Date(), status: 'open' },
  });
}

/** Begins a conversation. The same id begins it once. */
export async function openThread(
  tx: TalkClient,
  ends: Ends,
  author: Author,
  input: Message & { id: string; subject: string },
): Promise<string> {
  const { id, subject } = input;
  if (!isId(id)) throw new AppError('not_found');
  if (await tx.partnerThread.findUnique({ where: { id }, select: { id: true } })) return id;
  checkText(input.text);
  await tx.partnerThread.create({ data: { id, ...ends, subject: checkSubject(subject) } });
  await add(tx, { id, ...ends }, author, input);
  return id;
}

/** `ends`: who talks here now. A conversation with a former side can only be read. */
export async function answerThread(
  tx: TalkClient,
  id: string,
  ends: Partial<Ends>,
  author: Author,
  message: Message,
): Promise<void> {
  const thread = isId(id) ? await tx.partnerThread.findUnique({ where: { id } }) : null;
  if (!thread) throw new AppError('not_found');
  if ('resellerId' in ends && thread.resellerId !== ends.resellerId)
    throw new AppError('talk.over');
  await add(tx, thread, author, message);
}

export async function closeThread(tx: TalkClient, id: string): Promise<void> {
  const { count } = isId(id)
    ? await tx.partnerThread.updateMany({ where: { id }, data: { status: 'closed' } })
    : { count: 0 };
  if (count === 0) throw new AppError('not_found');
}
