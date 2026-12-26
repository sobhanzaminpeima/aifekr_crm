import { z } from 'zod';
import type { PartnerScope, Prisma } from '@/lib/db';
import { AppError } from '@/lib/errors';
import {
  answerThread,
  checkSubject,
  closeThread,
  listThreads,
  openThread,
  readThread,
  type NewFile,
} from '@/lib/talk';
import { isTypedRight } from '@/lib/text/typed';
import { cleanText } from '@/lib/text/normalize';
import { authorizePartner, type PartnerProof } from './roles';

// The messages of a reseller: with us, and with its own businesses.

const author = ({ me }: PartnerScope) => ({ id: me.userId, name: me.name });

export type Box = 'platform' | 'businesses';
export async function partnerThreads(s: PartnerScope, box: Box, before?: string) {
  authorizePartner(s, 'message.use');
  const isOurs = box === 'platform';
  const found = await listThreads(
    s.tx,
    { forBusinessId: isOurs ? null : { not: null } },
    isOurs ? 'them' : 'us',
    before,
  );
  const names = isOurs ? new Map<string, string>() : await namesOf(s);
  return {
    next: found.next,
    rows: found.rows.map((row) => ({
      ...row,
      business: row.forBusinessId && (names.get(row.forBusinessId) ?? null),
    })),
  };
}
async function namesOf(s: PartnerScope): Promise<Map<string, string>> {
  return new Map((await s.businesses({ limit: 200 })).map(({ id, name }) => [id, name]));
}

export async function partnerThread(s: PartnerScope, id: string) {
  authorizePartner(s, 'message.use');
  const row = z.uuid().safeParse(id).success
    ? await s.tx.partnerThread.findUnique({ where: { id }, select: { forBusinessId: true } })
    : null;
  if (!row) throw new AppError('not_found');
  const mine = row.forBusinessId ? 'us' : 'them';
  const found = await readThread(s.tx, id, mine);
  const [business] = row.forBusinessId
    ? await s.businesses({ id: row.forBusinessId, limit: 1 })
    : [];
  return { ...found, mine, business: business ?? null } as const;
}

export async function startTalk(
  s: PartnerScope,
  input: {
    id: string;
    /** null: with us. */
    businessId: string | null;
    subject: string;
    text: string;
    file: NewFile | null;
  },
): Promise<string> {
  authorizePartner(s, 'message.use');
  const { businessId, ...message } = input;
  if (businessId) {
    const [mine] = z.uuid().safeParse(businessId).success
      ? await s.businesses({ id: businessId, limit: 1 })
      : [];
    if (!mine) throw new AppError('not_found');
  }
  const id = await openThread(
    s.tx,
    { resellerId: s.house.id, forBusinessId: businessId },
    author(s),
    message,
  );
  await s.log('partner.message', { thread: id });
  return id;
}
export async function answerTalk(
  s: PartnerScope,
  id: string,
  message: { text: string; file: NewFile | null },
): Promise<void> {
  authorizePartner(s, 'message.use');
  await answerThread(s.tx, id, { resellerId: s.house.id }, author(s), message);
  await s.log('partner.message', { thread: id });
}
export async function closeTalk(s: PartnerScope, id: string): Promise<void> {
  authorizePartner(s, 'message.use');
  await closeThread(s.tx, id);
}

const mailInput = z.strictObject({
  id: z.uuid(),
  title: z.string(),
  text: z.string().transform(cleanText).pipe(z.string().min(1).max(4000)),
  /** Only businesses whose plan stands like this. Empty: all that are open. */
  subscription: z.enum(['', 'trial', 'active', 'past_due', 'ended']),
  typed: z.string(),
});
export type MailInput = z.input<typeof mailInput>;
const MOST = 1000;

export async function audienceOf(s: PartnerScope, subscription: string) {
  authorizePartner(s, 'message.use');
  const rows: { id: string; name: string }[] = [];
  let before: string | undefined;
  while (rows.length < MOST) {
    const page = await s.businesses({ before, limit: 200 });
    rows.push(
      ...page.filter(
        (row) => row.status === 'active' && (!subscription || row.subscription === subscription),
      ),
    );
    if (page.length < 200) break;
    before = page.at(-1)!.id;
  }
  return rows.map(({ id, name }) => ({ id, name }));
}

/** Saves whom it is for. sendMailing() then sends it, a few at a time. */
export async function planMailing(
  s: PartnerScope,
  input: MailInput,
  proof?: PartnerProof,
): Promise<string> {
  authorizePartner(s, 'mailing.send', proof);
  if (s.house.status !== 'active') throw new AppError('partner.sold.status');
  const read = mailInput.safeParse(input);
  if (!read.success) throw new AppError('talk.text');
  const { id, text, subscription, typed } = read.data;
  const title = checkSubject(read.data.title);
  if (await s.tx.mailing.findUnique({ where: { id }, select: { id: true } })) return id;
  const to = await audienceOf(s, subscription);
  if (to.length === 0) throw new AppError('mass.nobody');
  if (!isTypedRight(typed, String(to.length))) throw new AppError('mass.typed');
  await s.tx.mailing.create({
    data: {
      id,
      resellerId: s.house.id,
      target: 'businesses',
      filter: { subscription } satisfies Prisma.InputJsonObject,
      kind: 'service',
      title,
      text,
      sendAt: new Date(),
      state: 'sending',
      total: to.length,
      createdById: s.me.userId,
      authorName: s.me.name,
    },
  });
  await s.tx.mailingItem.createMany({
    data: to.map((one) => ({ mailingId: id, toId: one.id, toName: one.name })),
  });
  await s.log('partner.mailing', { mailing: id, total: to.length });
  return id;
}

const BATCH = 20;
/** Sends the next ones in this transaction. Returns whether something is left. */
export async function sendBatch(s: PartnerScope, id: string): Promise<boolean> {
  authorizePartner(s, 'mailing.send', { userId: s.me.userId } as PartnerProof);
  const [mailing] = await s.tx.$queryRaw<{ title: string; text: string; name: string }[]>`
    select "title", "text", "authorName" as name from "Mailing"
    where "id" = ${id}::uuid and "state" = 'sending' for update`;
  if (!mailing) return false;
  const items = await s.tx.mailingItem.findMany({
    where: { mailingId: id, state: 'waiting' },
    orderBy: { id: 'asc' },
    take: BATCH,
  });
  for (const { id: itemId, toId } of items) {
    // It may have moved away since the list was made.
    const [still] = await s.businesses({ id: toId, limit: 1 });
    const isHere = still?.status === 'active';
    if (isHere)
      await openThread(
        s.tx,
        { resellerId: s.house.id, forBusinessId: toId },
        { id: s.me.userId, name: mailing.name },
        { id: itemId, subject: mailing.title, text: mailing.text, mailingId: id },
      );
    await s.tx.mailingItem.updateMany({
      where: { id: itemId, state: 'waiting' },
      data: isHere
        ? { state: 'sent', threadId: itemId, sentAt: new Date() }
        : { state: 'skipped', reason: 'not_here' },
    });
  }
  if (items.length === BATCH) return true;
  await s.tx.mailing.updateMany({
    where: { id, state: 'sending' },
    data: { state: 'done', endedAt: new Date() },
  });
  return false;
}
export async function stopMailing(s: PartnerScope, id: string): Promise<void> {
  authorizePartner(s, 'message.use');
  const { count } = z.uuid().safeParse(id).success
    ? await s.tx.mailing.updateMany({
        where: { id, state: { in: ['planned', 'sending'] } },
        data: { state: 'stopped', endedAt: new Date() },
      })
    : { count: 0 };
  if (count === 0) throw new AppError('mass.over');
}

/** The last ones, with how many have it and how many have read it. */
export async function listMailings(
  tx: Pick<PartnerScope['tx'], 'mailing' | 'mailingItem' | 'partnerMessage'>,
) {
  const rows = await tx.mailing.findMany({
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 30,
  });
  const ids = rows.map(({ id }) => id);
  const states = await tx.mailingItem.groupBy({
    by: ['mailingId', 'state'],
    where: { mailingId: { in: ids } },
    _count: true,
  });
  const read = await tx.partnerMessage.groupBy({
    by: ['mailingId'],
    where: { mailingId: { in: ids }, readAt: { not: null } },
    _count: true,
  });
  const of = (id: string, state: string) =>
    states.find((row) => row.mailingId === id && row.state === state)?._count ?? 0;
  return rows.map((row) => ({
    ...row,
    sent: of(row.id, 'sent'),
    skipped: of(row.id, 'skipped'),
    waiting: of(row.id, 'waiting'),
    read: read.find(({ mailingId }) => mailingId === row.id)?._count ?? 0,
  }));
}
export type MailingRow = Awaited<ReturnType<typeof listMailings>>[number];
