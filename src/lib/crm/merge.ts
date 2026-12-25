import { z } from 'zod';
import { authorize } from '@/lib/access';
import { limitTo } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { startWork } from '@/lib/staff/work';
import { activity } from './history';

const fields = { id: true, name: true, version: true, tags: true } as const;
const addresses = {
  where: { deletedAt: null, channel: { in: ['phone', 'email'] } },
  select: { channel: true, value: true },
};

/** Duplicate suggestions must never reveal hidden records or contact details. */
export async function previewMerge(scope: TenantScope, id: string) {
  const grant = await authorize(scope, 'customer.view');
  await authorize(scope, 'customer.contact_details');
  await authorize(scope, 'customer.edit');
  await authorize(scope, 'customer.delete');
  const where = { ...limitTo(grant), deletedAt: null };
  const primary = await scope.tx.contact.findFirst({
    where: { ...where, id: z.uuid().parse(id), mergedIntoId: null },
    select: {
      ...fields,
      branchId: true,
      ownerId: true,
      kind: true,
      companyId: true,
      identities: addresses,
    },
  });
  if (!primary) throw new AppError('not_found');
  const { branchId, ownerId, kind, companyId } = primary;
  const same = { ...where, branchId, ownerId, kind, companyId };
  const merged = await scope.tx.contact.findMany({
    where: { ...same, mergedIntoId: id },
    select: { ...fields, identities: addresses },
    orderBy: { id: 'asc' },
  });
  const candidates = primary.identities.length
    ? await scope.tx.contact.findMany({
        where: {
          ...same,
          id: { not: id },
          mergedIntoId: null,
          mergedContacts: { none: {} },
          people: { none: {} },
          identities: {
            some: {
              deletedAt: null,
              OR: primary.identities.map(({ channel, value }) => ({ channel, value })),
            },
          },
        },
        select: { ...fields, identities: addresses },
        orderBy: { id: 'asc' },
        take: 20,
      })
    : [];
  return { primary, merged, candidates };
}

const pair = z.strictObject({
  id: z.uuid(),
  other: z.uuid(),
  version: z.int().positive(),
  otherVersion: z.int().positive(),
  undo: z.boolean(),
  confirmed: z.literal(true),
});

export async function mergePair(scope: TenantScope, raw: z.input<typeof pair>) {
  const { id, other, version, otherVersion, undo } = pair.parse(raw);
  await startWork(scope, 'customer.delete');
  const { primary, candidates, merged } = await previewMerge(scope, id);
  const source = (undo ? merged : candidates).find((row) => row.id === other);
  if (!source || id === other) throw new AppError('not_found');
  if (primary.version !== version || source.version !== otherVersion)
    throw new AppError('contact.conflict');
  const changed = await scope.tx.contact.updateMany({
    where: { id: other, version: otherVersion, mergedIntoId: undo ? id : null, deletedAt: null },
    data: { mergedIntoId: undo ? null : id, version: { increment: 1 } },
  });
  const kept = await scope.tx.contact.updateMany({
    where: { id, version, mergedIntoId: null, deletedAt: null },
    data: { version: { increment: 1 } },
  });
  if (changed.count !== 1 || kept.count !== 1) throw new AppError('contact.conflict');
  await activity(scope, id, undo ? 'unmerge' : 'merge');
  if (undo) await activity(scope, other, 'unmerge');
  await writeAudit(scope, {
    action: undo ? 'contact.unmerge' : 'contact.merge',
    targetType: 'Contact',
    targetId: other,
    before: { version: otherVersion, mergedIntoId: undo ? id : null },
    after: { version: otherVersion + 1, mergedIntoId: undo ? null : id },
  });
}
