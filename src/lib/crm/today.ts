import { accessOf, grantOf } from '@/lib/access';
import { limitTo } from '@/lib/access/records';
import { databaseNow, type TenantScope } from '@/lib/db';
import { addDays, dayIn, startOfDay } from '@/lib/time';

export async function overview(scope: TenantScope, zone: string) {
  const { tx } = scope;
  const access = await accessOf(scope);
  const now = await databaseNow(tx);
  const day = dayIn(now, zone);
  const span = { gte: startOfDay(day, zone), lt: startOfDay(addDays(day, 1), zone) };
  const work = grantOf(access, 'task.view');
  const sales = grantOf(access, 'deal.view');
  const customer = grantOf(access, 'customer.view');
  const pending = work ? { ...limitTo(work), deletedAt: null, completedAt: null } : null;
  const due = pending ? await tx.task.count({ where: { ...pending, dueAt: span } }) : null;
  const reminders = pending
    ? await tx.task.findMany({
        where: { ...pending, ownerId: scope.actor.id, remindAt: { lte: now } },
        select: { id: true, title: true, dueAt: true },
        orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
        take: 10,
      })
    : [];
  const open = sales
    ? await tx.deal.count({
        where: { ...limitTo(sales), deletedAt: null, stage: { state: 'open', deletedAt: null } },
      })
    : null;
  const fresh = customer
    ? await tx.contact.count({
        where: { ...limitTo(customer), mergedIntoId: null, deletedAt: null, createdAt: span },
      })
    : null;
  return { day, due, reminders, open, fresh };
}
