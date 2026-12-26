import { z } from 'zod';
import { accessOf, authorize, grantOf } from '@/lib/access';
import { limitTo, onlyAllowed } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import { databaseNow, type TenantScope } from '@/lib/db';
import { requireOpenCustomer } from '@/lib/plans/limits';
import { announce } from '@/lib/events';
import { AppError } from '@/lib/errors';
import { startWork } from '@/lib/staff/work';
import { customerForWork, title, linkCustomers } from './sales';
import { addDays, instantOf, wallClock } from '@/lib/time';

const taskInput = z.strictObject({
  title,
  contactId: z.uuid(),
  ownerId: z.uuid().optional(),
  dealId: z.uuid().optional(),
  dueAt: z.date(),
  remindAt: z.date().optional(),
  repeatDays: z.int().min(1).max(365).optional(),
});
export async function createTask(scope: TenantScope, raw: z.input<typeof taskInput>) {
  const { grant } = await startWork(scope, 'task.edit');
  const data = taskInput.parse(raw);
  if (data.remindAt && data.remindAt > data.dueAt) throw new AppError('crm.invalid');
  const contact = await customerForWork(scope, data.contactId);
  await requireOpenCustomer(scope, contact.id);
  const branchId = contact.branchId,
    ownerId = data.ownerId ?? scope.actor.id;
  onlyAllowed(grant, { branchId, ownerId });
  const receiver = grantOf(
    await accessOf({ ...scope, actor: { type: 'user', id: ownerId } }),
    'task.view',
  );
  if (!receiver) throw new AppError('not_found');
  onlyAllowed(receiver, { branchId, ownerId });
  const { tx, businessId } = scope;
  if (data.dealId) {
    const view = await authorize(scope, 'deal.view');
    if (
      !(await tx.deal.count({
        where: {
          ...limitTo(view),
          id: data.dealId,
          branchId,
          contactId: data.contactId,
          deletedAt: null,
        },
      }))
    )
      throw new AppError('not_found');
  }
  const row = await tx.task.create({
    data: { ...data, ownerId, businessId, branchId },
    select: { id: true, version: true },
  });
  await writeAudit(scope, {
    action: 'task.create',
    targetType: 'Task',
    targetId: row.id,
    after: { ownerId, version: 1 },
  });
  return row;
}

export async function completeTask(scope: TenantScope, id: string, version: number) {
  const { grant } = await startWork(scope, 'task.edit');
  const { tx, businessId } = scope;
  const task = await tx.task.findFirst({
    where: { ...limitTo(grant), id: z.uuid().parse(id), deletedAt: null },
  });
  if (!task) throw new AppError('not_found');
  if (task.version !== version || task.completedAt) throw new AppError('crm.conflict');
  const done = await tx.task.updateMany({
    where: { id, version, completedAt: null },
    data: { completedAt: await databaseNow(tx), version: { increment: 1 } },
  });
  if (!done.count) throw new AppError('crm.conflict');
  let next: string | null = null;
  if (task.repeatDays) {
    const { region } = await tx.business.findUniqueOrThrow({
      where: { id: businessId },
      select: { region: true },
    });
    const zone = region === 'iran' ? 'Asia/Tehran' : 'UTC';
    const { day, time } = wallClock(task.dueAt, zone);
    const dueAt = instantOf(addDays(day, task.repeatDays), time, zone);
    const remindAt = task.remindAt
      ? new Date(dueAt.getTime() - (task.dueAt.getTime() - task.remindAt.getTime()))
      : null;
    const { contactId, branchId, title, ownerId, dealId, repeatDays } = task;
    const row = await tx.task.create({
      data: {
        contactId,
        branchId,
        title,
        ownerId,
        dealId,
        repeatDays,
        businessId,
        dueAt,
        remindAt,
      },
      select: { id: true },
    });
    next = row.id;
    await writeAudit(scope, {
      action: 'task.create',
      targetType: 'Task',
      targetId: next,
      after: { ownerId, version: 1 },
    });
  }
  await writeAudit(scope, {
    action: 'task.complete',
    targetType: 'Task',
    targetId: id,
    before: { version },
    after: { version: version + 1, next },
  });
  await announce(scope, 'task.done', id);
  return next;
}

export async function tasks(scope: TenantScope, from?: Date, to?: Date) {
  const grant = await authorize(scope, 'task.view');
  const now = await databaseNow(scope.tx);
  const rows = await scope.tx.task.findMany({
    where: {
      ...limitTo(grant),
      deletedAt: null,
      completedAt: null,
      dueAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) },
    },
    orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
    take: 100,
    select: {
      id: true,
      version: true,
      title: true,
      dueAt: true,
      contactId: true,
      remindAt: true,
      repeatDays: true,
      ownerId: true,
    },
  });
  return (await linkCustomers(scope, rows)).map((row) => ({
    ...row,
    due: row.dueAt <= now,
    reminder: !!row.remindAt && row.remindAt <= now,
  }));
}
