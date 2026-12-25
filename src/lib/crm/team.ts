import { z } from 'zod';
import { authorize } from '@/lib/access';
import { limitTo } from '@/lib/access/records';
import { databaseNow, type TenantScope } from '@/lib/db';
import { writeAudit } from '@/lib/audit';
import { AppError } from '@/lib/errors';
import { startWork } from '@/lib/staff/work';
import { customerForWork } from './sales';

export async function watchState(scope: TenantScope, contactId: string) {
  await customerForWork(scope, contactId);
  const row = await scope.tx.contactWatch.findFirst({
    where: { contactId, userId: scope.actor.id },
    select: { version: true, deletedAt: true },
  });
  return { version: row?.version ?? 0, watching: row?.deletedAt === null };
}

export async function toggleWatch(scope: TenantScope, id: string, version: number) {
  await startWork(scope, 'customer.view');
  const { version: current, watching } = await watchState(scope, z.uuid().parse(id));
  if (version !== current) throw new AppError('contact.conflict');
  const {
    tx,
    businessId,
    actor: { id: userId },
  } = scope;
  if (!current) await tx.contactWatch.createMany({ data: [{ businessId, userId, contactId: id }] });
  else {
    const changed = await tx.contactWatch.updateMany({
      where: { contactId: id, userId, version },
      data: { deletedAt: watching ? await databaseNow(tx) : null, version: { increment: 1 } },
    });
    if (!changed.count) throw new AppError('contact.conflict');
  }
  await writeAudit(scope, {
    action: 'contact.watch',
    targetType: 'Contact',
    targetId: id,
    before: { watching },
    after: { watching: !watching },
  });
}

export async function teamFeed(scope: TenantScope) {
  const grant = await authorize(scope, 'customer.view');
  const userId = scope.actor.id;
  const visible = { ...limitTo(grant), deletedAt: null, mergedIntoId: null };
  const select = { id: true, name: true };
  const mentions = await scope.tx.contactActivity.findMany({
    where: { mentionedId: userId, contact: visible },
    select: { id: true, note: true, createdAt: true, contact: { select } },
    orderBy: { id: 'desc' },
    take: 10,
  });
  const watching = await scope.tx.contactWatch.findMany({
    where: { userId, deletedAt: null, contact: visible },
    select: {
      contact: {
        select: {
          ...select,
          activities: { orderBy: { id: 'desc' }, take: 1, select: { note: true, createdAt: true } },
        },
      },
    },
    orderBy: { updatedAt: 'desc' },
    take: 20,
  });
  return { mentions, watching };
}
