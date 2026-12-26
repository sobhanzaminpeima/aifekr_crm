import { z } from 'zod';
import { accessOf, grantOf, authorize } from '@/lib/access';
import { covers, limitTo } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import type { TenantScope } from '@/lib/db';
import { requireOpenCustomer } from '@/lib/plans/limits';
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

export async function addNote(
  scope: TenantScope,
  id: string,
  text: string,
  options: { mentionedId?: string; handover?: boolean } = {},
) {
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
    select: { id: true, branchId: true, ownerId: true },
  });
  if (!row) throw new AppError('not_found');
  await requireOpenCustomer(scope, row.id);
  const { mentionedId, handover } = z
    .strictObject({ mentionedId: z.uuid().optional(), handover: z.boolean().default(false) })
    .parse(options);
  if (mentionedId) {
    await authorize(scope, 'staff.view');
    const view = grantOf(
      await accessOf({ ...scope, actor: { type: 'user', id: mentionedId } }),
      'customer.view',
    );
    if (!view || !covers(view, row)) throw new AppError('not_found');
  }
  await scope.tx.contactActivity.createMany({
    data: [
      {
        businessId: scope.businessId,
        actorId: scope.actor.id,
        contactId: id,
        action: 'note',
        note,
        mentionedId,
        handover,
      },
    ],
  });
  await writeAudit(scope, {
    action: 'contact.note',
    targetType: 'Contact',
    targetId: id,
    after: { mentionedId: mentionedId ?? null, handover },
  });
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
    select: {
      id: true,
      contactId: true,
      createdAt: true,
      action: true,
      note: true,
      handover: true,
    },
  });
}
