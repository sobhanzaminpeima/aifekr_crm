import { z } from 'zod';
import { writePlatformAudit } from '@/lib/audit';
import { databaseNow, Prisma, type Platform, type PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { listMailings } from '@/lib/resellers/messages';
import {
  answerThread,
  checkSubject,
  closeThread,
  listThreads,
  openThread,
  readThread,
  type NewFile,
} from '@/lib/talk';
import { MAX_TEXT } from '@/lib/talk/limits';
import { cleanText } from '@/lib/text/normalize';
import { isTypedRight } from '@/lib/text/typed';
import { mayPlatform } from './actions';
import { authorizePlatform } from './authorize';
import { SUBSCRIPTION_STATUSES } from './business/plan';
import { isId } from './business/open';
import type { PlatformProof } from './proof';
import { LEVELS } from './resellers';

// The centre of our messages: with resellers and with the businesses that we serve ourselves. What a
// reseller and its customers write to each other is not here, and the database does not show it.
// Every message stays inside the product. No SMS and no email leaves from here.

export type TalkBox = 'businesses' | 'resellers';

async function namesOf({ tx }: PlatformScope, box: TalkBox, ids: string[]) {
  const where = { where: { id: { in: ids } }, select: { id: true, name: true } } as const;
  const rows =
    box === 'resellers' ? await tx.reseller.findMany(where) : await tx.business.findMany(where);
  return new Map(rows.map(({ id, name }) => [id, name]));
}

export async function platformThreads(scope: PlatformScope, box: TalkBox, before?: string) {
  const me = await authorizePlatform(scope, 'message.view');
  const isReseller = box === 'resellers';
  const found = await listThreads(
    scope.tx,
    isReseller ? { resellerId: { not: null } } : { resellerId: null },
    'us',
    before,
  );
  const idOf = (row: { resellerId: string | null; forBusinessId: string | null }) =>
    (isReseller ? row.resellerId : row.forBusinessId) ?? '';
  const names = await namesOf(scope, box, found.rows.map(idOf));
  return {
    next: found.next,
    rows: found.rows.map((row) => ({ ...row, with: names.get(idOf(row)) ?? null })),
    canWrite: mayPlatform(me.role, 'message.send'),
    canSendMany: mayPlatform(me.role, 'mailing.send'),
  };
}

/** Conversations whose last word is not ours, for the start page. */
export const waitingThreads = ({ tx }: PlatformScope) =>
  tx.partnerThread.count({ where: { status: 'open', lastSide: 'them' } });

export async function platformThread(scope: PlatformScope, id: string) {
  const me = await authorizePlatform(scope, 'message.view');
  // Somebody who only reads does not make it look answered.
  const found = await readThread(scope.tx, id, 'us', !mayPlatform(me.role, 'message.send'));
  const { resellerId, forBusinessId } = found.thread;
  const box: TalkBox = resellerId ? 'resellers' : 'businesses';
  const other = (resellerId ?? forBusinessId)!;
  return {
    ...found,
    box,
    otherId: other,
    other: (await namesOf(scope, box, [other])).get(other) ?? null,
    canWrite: mayPlatform(me.role, 'message.send'),
  };
}

/** Our people write in the name of the team. Which person it was stays in our log. */
const team = (staffId: string, name: string) => ({ id: staffId, name });
type Message = { text: string; file: NewFile | null };

export async function writeTo(
  scope: PlatformScope,
  input: Message & { id: string; box: TalkBox; toId: string; subject: string; team: string },
): Promise<string> {
  const { staffId } = await authorizePlatform(scope, 'message.send');
  const { box, toId, team: name, ...message } = input;
  await requireOther(scope, box, toId);
  const id = await openThread(scope.tx, endsOf(box, toId), team(staffId, name), message);
  await writePlatformAudit(scope, {
    action: 'message.send',
    targetType: 'PartnerThread',
    targetId: id,
  });
  return id;
}
const endsOf = (box: TalkBox, id: string) =>
  box === 'resellers'
    ? { resellerId: id, forBusinessId: null }
    : { resellerId: null, forBusinessId: id };
/** A customer of a reseller hears from its reseller, and not from us. */
async function requireOther({ tx }: PlatformScope, box: TalkBox, id: string): Promise<void> {
  const found = !isId(id)
    ? 0
    : box === 'resellers'
      ? await tx.reseller.count({ where: { id, status: { in: ['active', 'stopped', 'ended'] } } })
      : await tx.business.count({ where: { id, resellerId: null, status: { not: 'closed' } } });
  if (found === 0) throw new AppError('message.nobody');
}

export async function answerFromUs(
  scope: PlatformScope,
  id: string,
  { team: name, ...message }: Message & { team: string },
): Promise<void> {
  const { staffId } = await authorizePlatform(scope, 'message.send');
  const thread = isId(id) ? await scope.tx.partnerThread.findUnique({ where: { id } }) : null;
  if (!thread) throw new AppError('not_found');
  if (thread.forBusinessId) {
    const { resellerId } = await scope.tx.business.findUniqueOrThrow({
      where: { id: thread.forBusinessId },
      select: { resellerId: true },
    });
    if (resellerId) throw new AppError('talk.over');
  }
  await answerThread(scope.tx, id, {}, team(staffId, name), message);
  await writePlatformAudit(scope, {
    action: 'message.send',
    targetType: 'PartnerThread',
    targetId: id,
  });
}
export async function closeFromUs(scope: PlatformScope, id: string): Promise<void> {
  await authorizePlatform(scope, 'message.send');
  await closeThread(scope.tx, id);
}

// ---------------------------------------------------------------- one message to many

const filterSchema = z.discriminatedUnion('target', [
  z.strictObject({
    target: z.literal('businesses'),
    region: z.enum(['iran', 'international']).optional(),
    planId: z.uuid().optional(),
    subscription: z.enum(SUBSCRIPTION_STATUSES).optional(),
  }),
  z.strictObject({
    target: z.literal('resellers'),
    region: z.enum(['iran', 'international']).optional(),
    level: z.enum(LEVELS).optional(),
  }),
]);
export type MailFilter = z.output<typeof filterSchema>;

const audience = (filter: MailFilter) => {
  const region = filter.region ? Prisma.sql`and x."region"::text = ${filter.region}` : Prisma.empty;
  if (filter.target === 'resellers')
    return Prisma.sql`from "Reseller" x where x."status" in ('active', 'stopped') ${region}
      ${filter.level ? Prisma.sql`and x."level" = ${filter.level}` : Prisma.empty}`;
  return Prisma.sql`from "Business" x left join "Subscription" s on s."businessId" = x."id"
    where x."status" = 'active' and x."resellerId" is null ${region}
      ${filter.planId ? Prisma.sql`and s."planId" = ${filter.planId}::uuid` : Prisma.empty}
      ${filter.subscription ? Prisma.sql`and s."status"::text = ${filter.subscription}` : Prisma.empty}`;
};
function checkFilter(wanted: unknown): MailFilter {
  const read = filterSchema.safeParse(wanted);
  if (!read.success) throw new AppError('mass.filter');
  return read.data;
}

export async function mailingPreview(scope: PlatformScope, wanted: MailFilter) {
  const me = await authorizePlatform(scope, 'message.view');
  if (!mayPlatform(me.role, 'mailing.send')) throw new AppError('access.denied');
  const from = audience(checkFilter(wanted));
  const [row] = await scope.tx.$queryRaw<{ total: number }[]>`
    select count(*)::int as total ${from}`;
  const sample = await scope.tx.$queryRaw<{ id: string; name: string }[]>`
    select x."id"::text, x."name" ${from} order by x."id" desc limit 8`;
  return { total: row!.total, sample };
}

export type NewMailing = {
  id: string;
  filter: MailFilter;
  title: string;
  text: string;
  /** null: now. */
  sendAt: Date | null;
  typed: string;
  team: string;
};
const YEAR = 366 * 86_400_000;
/** Saves whom it is for. The worker sends it when its time has come. */
export async function planOurMailing(
  scope: PlatformScope,
  input: NewMailing,
  proof?: PlatformProof,
): Promise<string> {
  const me = await authorizePlatform(scope, 'mailing.send', proof);
  const { tx } = scope;
  const filter = checkFilter(input.filter);
  const { id } = input;
  if (!isId(id)) throw new AppError('not_found');
  if (await tx.mailing.findUnique({ where: { id }, select: { id: true } })) return id;
  const title = checkSubject(input.title);
  const text = cleanText(input.text);
  if (text.length < 1 || text.length > MAX_TEXT) throw new AppError('talk.text');
  const now = await databaseNow(tx);
  const sendAt = input.sendAt && input.sendAt > now ? input.sendAt : now;
  if (sendAt.getTime() - now.getTime() > YEAR) throw new AppError('mailing.time');
  const rows = await tx.$queryRaw<{ id: string; name: string }[]>`
    select x."id"::text, x."name" ${audience(filter)} order by x."id"`;
  if (rows.length === 0) throw new AppError('mass.nobody');
  if (!isTypedRight(input.typed, String(rows.length))) throw new AppError('mass.typed');
  await tx.mailing.create({
    data: {
      id,
      target: filter.target,
      filter,
      kind: 'service',
      title,
      text,
      sendAt,
      state: 'planned',
      total: rows.length,
      createdById: me.staffId,
      authorName: input.team,
    },
  });
  await tx.$executeRaw`
    insert into "MailingItem" ("mailingId", "toId", "toName")
    select ${id}::uuid, t."id", t."name"
    from unnest(${rows.map((row) => row.id)}::uuid[], ${rows.map((row) => row.name)}::text[]) as t("id", "name")`;
  await writePlatformAudit(scope, {
    action: 'mailing.plan',
    targetType: 'Mailing',
    targetId: id,
    after: { filter, title, total: rows.length, sendAt: sendAt.toISOString() },
  });
  return id;
}

/** What was sent stays. Nothing more goes out. */
export async function stopOurMailing(scope: PlatformScope, id: string): Promise<void> {
  const me = await authorizePlatform(scope, 'message.view');
  if (!mayPlatform(me.role, 'mailing.send')) throw new AppError('access.denied');
  if (!isId(id)) throw new AppError('not_found');
  const { count } = await scope.tx.mailing.updateMany({
    where: { id, state: { in: ['planned', 'sending'] } },
    data: { state: 'stopped', endedAt: new Date() },
  });
  if (count === 0) throw new AppError('mass.over');
  await writePlatformAudit(scope, {
    action: 'mailing.stop',
    targetType: 'Mailing',
    targetId: id,
  });
}
export async function ourMailings(scope: PlatformScope) {
  await authorizePlatform(scope, 'message.view');
  return listMailings(scope.tx);
}

// ---------------------------------------------------------------- the worker

const BATCH = 50;
type Due = { id: string; createdById: string };

/** Some more of one mailing, all in one transaction with their marks. False: nothing is left. */
async function sendSome(platform: Pick<Platform, 'withPlatform'>, due: Due): Promise<boolean> {
  // The one who confirmed it, with the rights of now. The proof was asked at the confirmation.
  return platform.withPlatform({ type: 'support', id: due.createdById }, async (scope) => {
    const { tx } = scope;
    // One worker at a time, and a stop waits for this batch or comes before it.
    const [mailing] = await tx.$queryRaw<
      { title: string; text: string; target: string; authorName: string }[]
    >`select "title", "text", "target", "authorName" from "Mailing"
      where "id" = ${due.id}::uuid and "state" in ('planned', 'sending') for update`;
    if (!mailing) return false;
    const me = await authorizePlatform(scope, 'message.view');
    if (!mayPlatform(me.role, 'mailing.send')) throw new AppError('access.denied');
    const items = await tx.mailingItem.findMany({
      where: { mailingId: due.id, state: 'waiting' },
      orderBy: { id: 'asc' },
      take: BATCH,
    });
    const box = mailing.target as TalkBox;
    const ids = items.map(({ toId }) => toId);
    const still = new Set(
      (box === 'resellers'
        ? await tx.reseller.findMany({
            where: { id: { in: ids }, status: { in: ['active', 'stopped'] } },
            select: { id: true },
          })
        : await tx.business.findMany({
            where: { id: { in: ids }, status: 'active', resellerId: null },
            select: { id: true },
          })
      ).map(({ id }) => id),
    );
    for (const { id, toId } of items) {
      const isThere = still.has(toId);
      if (isThere)
        await openThread(tx, endsOf(box, toId), team(due.createdById, mailing.authorName), {
          id,
          subject: mailing.title,
          text: mailing.text,
          mailingId: due.id,
        });
      await tx.mailingItem.updateMany({
        where: { id, state: 'waiting' },
        data: isThere
          ? { state: 'sent', threadId: id, sentAt: new Date() }
          : { state: 'skipped', reason: 'not_here' },
      });
    }
    const isOver = items.length < BATCH;
    await tx.mailing.updateMany({
      where: { id: due.id },
      data: isOver ? { state: 'done', endedAt: new Date() } : { state: 'sending' },
    });
    return !isOver;
  });
}

/** Everything whose time has come. */
export async function runMailings(
  platform: Pick<Platform, 'withPlatform'>,
  { signal, onError }: { signal: AbortSignal; onError: (id: string, error: unknown) => void },
): Promise<number> {
  const due = await platform.withPlatform({ type: 'system', id: 'mailings' }, async ({ tx }) =>
    tx.mailing.findMany({
      where: { state: { in: ['planned', 'sending'] }, sendAt: { lte: await databaseNow(tx) } },
      orderBy: { sendAt: 'asc' },
      select: { id: true, createdById: true },
    }),
  );
  for (const one of due) {
    try {
      while (!signal.aborted && (await sendSome(platform, one)));
    } catch (error) {
      onError(one.id, error);
    }
  }
  return due.length;
}

/** To whom somebody can write. The newest first. */
export async function receivers(scope: PlatformScope, box: TalkBox) {
  await authorizePlatform(scope, 'message.send');
  const what = {
    select: { id: true, name: true },
    orderBy: { id: 'desc' },
    take: 500,
  } as const;
  return box === 'resellers'
    ? scope.tx.reseller.findMany({
        where: { status: { in: ['active', 'stopped', 'ended'] } },
        ...what,
      })
    : scope.tx.business.findMany({
        where: { resellerId: null, status: { not: 'closed' } },
        ...what,
      });
}
