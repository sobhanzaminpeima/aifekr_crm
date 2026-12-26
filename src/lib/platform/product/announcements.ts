import { z } from 'zod';
import { writePlatformAudit } from '@/lib/audit';
import {
  databaseNow,
  Prisma,
  type AnnouncementKind,
  type PlatformScope,
  type Region,
} from '@/lib/db';
import { AppError } from '@/lib/errors';
import { mayPlatform } from '@/lib/platform/actions';
import { authorizePlatform } from '@/lib/platform/authorize';
import { planNames } from '@/lib/platform/business/look';
import { isId } from '@/lib/platform/business/open';
import type { PlatformProof } from '@/lib/platform/proof';
import { OURS } from '@/lib/resellers/brand';
import { cleanLine, cleanText } from '@/lib/text/normalize';

export const ANNOUNCEMENT_KINDS = ['news', 'maintenance', 'important'] as const;
const MAX_TITLE = 100;
const MAX_TEXT = 500;
const SHOWN = 50;

export type AnnouncementInput = {
  kind: AnnouncementKind;
  titleFa: string;
  titleEn: string;
  textFa: string;
  textEn: string;
  /** Empty: all. */
  regions: readonly Region[];
  planIds: readonly string[];
  ownersOnly: boolean;
  /** Also the customers of resellers. The text must then not name us. */
  toResellers: boolean;
  startsAt: Date;
  endsAt: Date | null;
};

export type AnnouncementState = 'draft' | 'planned' | 'shown' | 'over' | 'withdrawn';
export function stateOf(
  row: { publishedAt: Date | null; withdrawnAt: Date | null; startsAt: Date; endsAt: Date | null },
  now: Date,
): AnnouncementState {
  if (row.withdrawnAt) return 'withdrawn';
  if (!row.publishedAt) return 'draft';
  if (row.endsAt && row.endsAt <= now) return 'over';
  return row.startsAt > now ? 'planned' : 'shown';
}

export async function listAnnouncements(scope: PlatformScope) {
  const me = await authorizePlatform(scope, 'announcement.view');
  const rows = await scope.tx.announcement.findMany({
    orderBy: { createdAt: 'desc' },
    take: SHOWN,
    select: {
      id: true,
      kind: true,
      titleFa: true,
      titleEn: true,
      startsAt: true,
      endsAt: true,
      publishedAt: true,
      withdrawnAt: true,
      _count: { select: { reads: true } },
    },
  });
  const now = await databaseNow(scope.tx);
  return {
    canEdit: mayPlatform(me.role, 'announcement.edit'),
    rows: rows.map(({ _count, ...row }) => ({
      ...row,
      state: stateOf(row, now),
      reads: _count.reads,
    })),
  };
}
export type AnnouncementRow = Awaited<ReturnType<typeof listAnnouncements>>['rows'][number];

/** How many businesses the audience is now. The database asks the same for each of them. */
async function audienceOf(
  { tx }: PlatformScope,
  {
    regions,
    planIds,
    toResellers,
  }: { regions: readonly string[]; planIds: readonly string[]; toResellers: boolean },
): Promise<number> {
  const [row] = await tx.$queryRaw<{ total: number }[]>`
    select count(*)::int as total
    from "Business" b join "Subscription" s on s."businessId" = b."id"
    where b."status" = 'active' and (${toResellers} or b."resellerId" is null)
      ${regions.length ? Prisma.sql`and b."region"::text = any(${regions}::text[])` : Prisma.empty}
      ${planIds.length ? Prisma.sql`and s."planId" = any(${planIds}::uuid[])` : Prisma.empty}`;
  return row!.total;
}

export async function readAnnouncement(scope: PlatformScope, id: string) {
  const me = await authorizePlatform(scope, 'announcement.view');
  const row = isId(id)
    ? await scope.tx.announcement.findUnique({
        where: { id },
        include: { _count: { select: { reads: true } } },
      })
    : null;
  if (!row) throw new AppError('not_found');
  const { _count, ...rest } = row;
  return {
    ...rest,
    state: stateOf(row, await databaseNow(scope.tx)),
    reads: _count.reads,
    audience: await audienceOf(scope, row),
    plans: await planNames(scope),
    canEdit: mayPlatform(me.role, 'announcement.edit'),
    canPublish: mayPlatform(me.role, 'announcement.publish'),
  };
}
export type AnnouncementPage = Awaited<ReturnType<typeof readAnnouncement>>;

/** For the page of a new one. */
export async function plansToChoose(scope: PlatformScope) {
  await authorizePlatform(scope, 'announcement.edit');
  return planNames(scope);
}

const audience = z.object({
  kind: z.enum(ANNOUNCEMENT_KINDS),
  regions: z.array(z.enum(['iran', 'international'])),
  planIds: z.array(z.uuid()),
});

async function check({ tx }: PlatformScope, input: AnnouncementInput) {
  const read = audience.safeParse(input);
  if (!read.success) throw new AppError('not_found');
  const line = (name: 'titleFa' | 'titleEn') => {
    const text = cleanLine(input[name]);
    if (!text || text.length > MAX_TITLE) throw new AppError(`announcement.${name}`);
    return text;
  };
  const words = (name: 'textFa' | 'textEn') => {
    const text = cleanText(input[name]);
    if (!text || text.length > MAX_TEXT) throw new AppError(`announcement.${name}`);
    return text;
  };
  const { startsAt, endsAt, ownersOnly, toResellers } = input;
  if (endsAt && endsAt <= startsAt) throw new AppError('announcement.end');
  const planIds = [...new Set(read.data.planIds)];
  const known = await tx.plan.count({ where: { id: { in: planIds } } });
  if (known !== planIds.length) throw new AppError('not_found');
  const said = {
    titleFa: line('titleFa'),
    titleEn: line('titleEn'),
    textFa: words('textFa'),
    textEn: words('textEn'),
  };
  if (toResellers && Object.values(said).some((text) => OURS.test(text)))
    throw new AppError('announcement.ours');
  return {
    kind: read.data.kind,
    ...said,
    regions: [...new Set(read.data.regions)],
    planIds,
    ownersOnly,
    toResellers,
    startsAt,
    endsAt,
  };
}

/** Saves a draft. `id` null: a new one. What is published does not change any more. */
export async function saveAnnouncement(
  scope: PlatformScope,
  id: string | null,
  input: AnnouncementInput,
): Promise<string> {
  const me = await authorizePlatform(scope, 'announcement.edit');
  const data = await check(scope, input);
  const { announcement } = scope.tx;
  let saved = id;
  if (saved === null) {
    const row = await announcement.create({
      data: { ...data, createdById: me.staffId },
      select: { id: true },
    });
    saved = row.id;
  } else {
    const { count } = isId(saved)
      ? await announcement.updateMany({ where: { id: saved, publishedAt: null }, data })
      : { count: 0 };
    if (count === 0) throw new AppError('announcement.published');
  }
  await writePlatformAudit(scope, {
    action: id === null ? 'announcement.create' : 'announcement.save',
    targetType: 'Announcement',
    targetId: saved,
    after: data,
  });
  return saved;
}

/** From now on, or from its start, everybody of the audience sees it. */
export async function publishAnnouncement(
  scope: PlatformScope,
  id: string,
  proof?: PlatformProof,
): Promise<void> {
  await authorizePlatform(scope, 'announcement.publish', proof);
  if (!isId(id)) throw new AppError('not_found');
  const now = await databaseNow(scope.tx);
  const { announcement } = scope.tx;
  const row = await announcement.findUnique({ where: { id }, select: { endsAt: true } });
  if (!row) throw new AppError('not_found');
  if (row.endsAt && row.endsAt <= now) throw new AppError('announcement.end');
  const { count } = await announcement.updateMany({
    where: { id, publishedAt: null },
    data: { publishedAt: now },
  });
  if (count === 0) throw new AppError('announcement.published');
  await writePlatformAudit(scope, {
    action: 'announcement.publish',
    targetType: 'Announcement',
    targetId: id,
  });
}

/** Takes it away from everybody at once. It does not come back: write a new one. */
export async function withdrawAnnouncement(
  scope: PlatformScope,
  id: string,
  proof?: PlatformProof,
): Promise<void> {
  await authorizePlatform(scope, 'announcement.publish', proof);
  if (!isId(id)) throw new AppError('not_found');
  const { count } = await scope.tx.announcement.updateMany({
    where: { id, publishedAt: { not: null }, withdrawnAt: null },
    data: { withdrawnAt: await databaseNow(scope.tx) },
  });
  if (count === 0) throw new AppError('announcement.over');
  await writePlatformAudit(scope, {
    action: 'announcement.withdraw',
    targetType: 'Announcement',
    targetId: id,
  });
}
