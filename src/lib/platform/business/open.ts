import { z } from 'zod';
import { writeBusinessAudit, writePlatformAudit } from '@/lib/audit';
import type { BusinessClient, BusinessStatus, PlatformScope, Region } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { cleanLine } from '@/lib/text/normalize';

export const isId = (id: string) => z.uuid().safeParse(id).success;

const MIN_REASON = 3;
const MAX_REASON = 500;
/** Why we do something to a customer. Their owner reads it too. */
export function checkReason(typed: string): string {
  const reason = cleanLine(typed);
  if (reason.length < MIN_REASON || reason.length > MAX_REASON) {
    throw new AppError('business.reason');
  }
  return reason;
}

export type OpenBusiness = {
  id: string;
  name: string;
  region: Region;
  status: BusinessStatus;
  own: BusinessClient;
};

/**
 * Opens one business for changes, after authorizePlatform(). It locks the row, so two of us cannot
 * change the same business at once, and nobody opens a support access in between.
 */
export async function openForWork(scope: PlatformScope, id: string): Promise<OpenBusiness> {
  if (!isId(id)) throw new AppError('not_found');
  const own = await scope.forBusiness(id);
  await scope.tx.$queryRaw`select "id" from "Business" where "id" = ${id}::uuid for no key update`;
  const row = await own.business.findUnique({
    where: { id },
    select: { id: true, name: true, region: true, status: true },
  });
  if (!row) throw new AppError('not_found');
  return { ...row, own };
}

/** The same, for work that makes no sense on a closed business. */
export async function openUnlessClosed(scope: PlatformScope, id: string): Promise<OpenBusiness> {
  const business = await openForWork(scope, id);
  if (business.status === 'closed') throw new AppError('business.is_closed');
  return business;
}

/** One line into our log and one into the log that the owner of the business reads. */
export async function writeBoth(
  scope: PlatformScope,
  { id, own }: Pick<OpenBusiness, 'id' | 'own'>,
  entry: { action: string; before?: unknown; after?: unknown },
): Promise<void> {
  const line = { ...entry, targetType: 'Business', targetId: id };
  await writePlatformAudit(scope, line);
  await writeBusinessAudit(scope, own, id, line);
}

/** What a work on one business came to. `skipped`: it was already as wanted. */
export type Outcome = 'done' | 'skipped';
