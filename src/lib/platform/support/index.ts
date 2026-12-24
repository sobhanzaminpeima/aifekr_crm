import { z } from 'zod';
import { writePlatformAudit } from '@/lib/audit';
import type { PlatformScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { mayPlatform } from '@/lib/platform/actions';
import { authorizePlatform } from '@/lib/platform/authorize';
import { checkWish } from '@/lib/support/access';
import { cleanLine } from '@/lib/text/normalize';

const SHOWN = 100;
const PAST_SHOWN = 50;
const FOUND = 10;
const isId = (id: string) => z.uuid().safeParse(id).success;

const ROW = {
  id: true,
  businessId: true,
  business: { select: { name: true } },
  status: true,
  scope: true,
  hours: true,
  reason: true,
  staffId: true,
  staffName: true,
  createdAt: true,
  endsAt: true,
  endedAt: true,
} as const;

/**
 * Whom somebody sees: an owner of the platform everything, the others only their own and what waits
 * for somebody to take it.
 */
const seenBy = ({ staffId, role }: { staffId: string; role: string }) =>
  mayPlatform(role, 'support.end_other')
    ? {}
    : { OR: [{ staffId }, { staffId: null, status: 'open' as const }] };

/** The permissions and requests that this person may see: what waits and is open, and the last ones. */
export async function listSupport(scope: PlatformScope) {
  const me = await authorizePlatform(scope, 'support.view');
  const { supportAccess } = scope.tx;
  const isLive = {
    OR: [{ status: 'requested' as const }, { status: 'open' as const, endsAt: { gt: new Date() } }],
  };
  const live = await supportAccess.findMany({
    where: { AND: [seenBy(me), isLive] },
    select: ROW,
    orderBy: { createdAt: 'desc' },
    take: SHOWN,
  });
  const past = await supportAccess.findMany({
    where: { AND: [seenBy(me), { NOT: isLive }] },
    select: ROW,
    orderBy: { createdAt: 'desc' },
    take: PAST_SHOWN,
  });
  const canEndOthers = mayPlatform(me.role, 'support.end_other');
  const withRights = live.map((row) => {
    const isMine = row.staffId === me.staffId;
    const isOpen = row.status === 'open';
    return {
      ...row,
      canTake: isOpen && row.staffId === null && mayPlatform(me.role, 'support.enter'),
      canEnter: isOpen && isMine && mayPlatform(me.role, 'support.enter'),
      canEnd: isMine || canEndOthers,
    };
  });
  return {
    seesAll: canEndOthers,
    mine: withRights.filter(({ staffId }) => staffId === me.staffId),
    free: withRights.filter(({ staffId }) => staffId === null),
    others: withRights.filter(({ staffId }) => staffId !== null && staffId !== me.staffId),
    past,
  };
}
export type SupportList = Awaited<ReturnType<typeof listSupport>>;

/** For the choice of a business: active ones by a part of the name, or by the id. */
export async function businessesToHelp(scope: PlatformScope, typed: string) {
  await authorizePlatform(scope, 'support.request');
  const search = cleanLine(typed).slice(0, 100);
  if (!search) return [];
  const rows = await scope.businesses({ search, status: 'active', limit: FOUND });
  return rows.map(({ id, name, industry, region }) => ({ id, name, industry, region }));
}

/** The one that was chosen, or "not_found". */
export async function businessToHelp(scope: PlatformScope, id: string) {
  await authorizePlatform(scope, 'support.request');
  const row = isId(id)
    ? await scope.tx.business.findFirst({
        where: { id, status: 'active' },
        select: { id: true, name: true },
      })
    : null;
  if (!row) throw new AppError('not_found');
  return row;
}

/** Asks the owners. The database writes it into their log and alerts them. */
export async function askSupport(
  scope: PlatformScope,
  input: { businessId: string; scope: string; hours: number; reason: string },
): Promise<string> {
  await authorizePlatform(scope, 'support.request');
  const wish = checkWish(input);
  const { businessId } = input;
  if (!isId(businessId)) throw new AppError('not_found');
  const id = await scope.requestSupport({ businessId, ...wish });
  // Not active, or a request of this person waits there already.
  if (!id) throw new AppError('support.cannot_ask');
  await writePlatformAudit(scope, {
    action: 'support_access.request',
    targetType: 'Business',
    targetId: businessId,
    after: { accessId: id, ...wish },
  });
  return id;
}

/** One that this person may see, or the same answer as for one that does not exist. */
async function findOne(scope: PlatformScope, me: { staffId: string; role: string }, id: string) {
  const row = isId(id)
    ? await scope.tx.supportAccess.findFirst({
        where: { AND: [seenBy(me), { id }] },
        select: { businessId: true, status: true, staffId: true, endsAt: true },
      })
    : null;
  if (!row) throw new AppError('not_found');
  return row;
}

/** Takes an access that an owner opened for whoever helps. Only one of us gets it. */
export async function takeSupport(scope: PlatformScope, id: string): Promise<void> {
  const me = await authorizePlatform(scope, 'support.enter');
  const { businessId } = await findOne(scope, me, id);
  if (!(await scope.takeSupport(id))) throw new AppError('support.over');
  await writePlatformAudit(scope, {
    action: 'support_access.take',
    targetType: 'Business',
    targetId: businessId,
    after: { accessId: id },
  });
}

/** Gives an access back early, or takes a request back. That of a colleague only as an owner. */
export async function endSupport(scope: PlatformScope, id: string): Promise<void> {
  const me = await authorizePlatform(scope, 'support.view');
  const row = await findOne(scope, me, id);
  if (row.staffId !== me.staffId) await authorizePlatform(scope, 'support.end_other');
  const isOver = row.status === 'open' && row.endsAt! <= new Date();
  if (isOver || !(await scope.endSupport(id))) throw new AppError('support.over');
  if (row.status === 'open') await scope.alertOwners(row.businessId, 'support_ended', {});
  await writePlatformAudit(scope, {
    action: 'support_access.end',
    targetType: 'Business',
    targetId: row.businessId,
    before: { status: row.status },
    after: { accessId: id },
  });
}
