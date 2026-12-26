import { accessOf, allows } from '@/lib/access';
import { stopAfterAnswer } from '@/lib/care/send';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { startReading } from '@/lib/staff/work';
import {
  answerThread,
  closeThread,
  listThreads,
  openThread,
  readThread,
  type NewFile,
} from '@/lib/talk';
import { databaseNow } from '@/lib/db';
import { providerOf } from './provider';

// The messages of a business with the side that serves it: a reseller, or us. Its owners read and
// write them. What was said with a former side stays to be read.

type Message = { text: string; file: NewFile | null };

async function begin(s: TenantScope) {
  await startReading(s, 'subscription.view');
  const provider = await providerOf(s);
  return { provider, resellerId: provider?.resellerId ?? null };
}
async function authorOf({ tx, actor }: TenantScope) {
  if (actor.type !== 'user') throw new AppError('access.denied');
  const { name } = await tx.user.findUniqueOrThrow({
    where: { id: actor.id },
    select: { name: true },
  });
  return { id: actor.id, name: name ?? '' };
}

export async function readInbox(s: TenantScope, before?: string) {
  const { provider } = await begin(s);
  return { provider, ...(await listThreads(s.tx, {}, 'them', before)) };
}
export async function readTalk(s: TenantScope, id: string) {
  const { provider, resellerId } = await begin(s);
  const found = await readThread(s.tx, id, 'them');
  return { ...found, provider, canAnswer: found.thread.resellerId === resellerId };
}
export async function writeToProvider(
  s: TenantScope,
  input: Message & { id: string; subject: string },
): Promise<string> {
  const { resellerId } = await begin(s);
  const ends = { resellerId, forBusinessId: s.businessId };
  await stopAfterAnswer(s);
  return openThread(s.tx, ends, await authorOf(s), input);
}
export async function answerProvider(s: TenantScope, id: string, message: Message): Promise<void> {
  const { resellerId } = await begin(s);
  await stopAfterAnswer(s);
  await answerThread(s.tx, id, { resellerId }, await authorOf(s), message);
}
export async function closeMyTalk(s: TenantScope, id: string): Promise<void> {
  await begin(s);
  await closeThread(s.tx, id);
}

/** What an owner should look at now: unread messages, and a move that waits for a yes or a no. */
export async function newsForOwner(s: TenantScope) {
  const access = await accessOf(s);
  if (!access || !allows(access, 'subscription.view')) return null;
  const unread = await s.tx.partnerThread.count({
    where: { messages: { some: { side: 'us', readAt: null } } },
  });
  const move = await s.tx.businessMove.count({
    where: { state: 'asked', expiresAt: { gt: await databaseNow(s.tx) } },
  });
  return { unread, move: move > 0 };
}
