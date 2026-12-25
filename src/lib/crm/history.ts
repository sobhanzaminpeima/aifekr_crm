import { z } from 'zod';
import { authorize } from '@/lib/access';
import { limitTo } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { startWork } from '@/lib/staff/work';
import { cleanText } from '@/lib/text/normalize';

export async function activity(
  scope: TenantScope,
  contactId: string,
  action: 'create' | 'update' | 'archive' | 'restore' | 'merge' | 'unmerge' | 'note',
  note: string | null = null,
) {
  await scope.tx.contactActivity.createMany({
    data: [{ businessId: scope.businessId, actorId: scope.actor.id, contactId, action, note }],
  });
}

export async function addNote(scope: TenantScope, id: string, text: string) {
  const { grant } = await startWork(scope, 'customer.edit');
  await authorize(scope, 'customer.view');
  const note = z
    .string()
    .max(8000)
    .transform(cleanText)
    .pipe(z.string().min(1).max(4000))
    .parse(text);
  const row = await scope.tx.contact.findFirst({
    where: { ...limitTo(grant), id: z.uuid().parse(id), mergedIntoId: null, deletedAt: null },
    select: { id: true },
  });
  if (!row) throw new AppError('not_found');
  await activity(scope, id, 'note', note);
  await writeAudit(scope, { action: 'contact.note', targetType: 'Contact', targetId: id });
}

/** A link leaves each note on its original record, even after undo. */
export async function timeline(scope: TenantScope, id: string, before?: string) {
  const grant = await authorize(scope, 'customer.view');
  const where = { ...limitTo(grant), deletedAt: null };
  const root = await scope.tx.contact.findFirst({
    where: { ...where, id: z.uuid().parse(id), mergedIntoId: null },
    select: { id: true },
  });
  if (!root) throw new AppError('not_found');
  return scope.tx.contactActivity.findMany({
    where: {
      contact: { ...where, OR: [{ id }, { mergedIntoId: id }] },
      ...(before ? { id: { lt: z.uuid().parse(before) } } : {}),
    },
    orderBy: { id: 'desc' },
    take: 50,
    select: { id: true, contactId: true, createdAt: true, action: true, note: true },
  });
}
