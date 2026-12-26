import { z } from 'zod';
import { accessOf, grantOf, authorize } from '@/lib/access';
import { limitTo, onlyAllowed } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import { databaseNow, type TenantScope } from '@/lib/db';
import { requireOpenCustomer } from '@/lib/plans/limits';
import { announce } from '@/lib/events';
import { AppError } from '@/lib/errors';
import { isCurrency, parseMoney } from '@/lib/money';
import { startWork } from '@/lib/staff/work';
import { cleanLine, searchText } from '@/lib/text/normalize';
import { isDay } from '@/lib/time';

export const title = z.string().max(800).transform(cleanLine).pipe(z.string().min(1).max(200));
const pipeline = z.strictObject({
  name: title,
  open: z.array(title).min(1).max(20),
  won: title,
  lost: title,
});
export async function createPipeline(scope: TenantScope, raw: z.input<typeof pipeline>) {
  await startWork(scope, 'deal.edit');
  await authorize(scope, 'field.edit');
  const { name, open, won, lost } = pipeline.parse(raw);
  const names = [...open, won, lost];
  if (new Set(names.map(searchText)).size !== names.length) throw new AppError('crm.invalid');
  const { businessId, tx } = scope;
  const { id } = await tx.pipeline.create({ data: { businessId, name }, select: { id: true } });
  await tx.pipelineStage.createMany({
    data: names.map((name, position) => ({
      name,
      businessId,
      pipelineId: id,
      position,
      state: position < open.length ? 'open' : position === open.length ? 'won' : 'lost',
    })),
  });
  await writeAudit(scope, {
    action: 'deal.pipeline',
    targetType: 'Pipeline',
    targetId: id,
    after: { name, stages: names },
  });
  return id;
}

export async function pipelines(scope: TenantScope) {
  await authorize(scope, 'deal.view');
  return scope.tx.pipeline.findMany({
    where: { deletedAt: null },
    orderBy: { id: 'asc' },
    select: {
      name: true,
      id: true,
      stages: {
        where: { deletedAt: null },
        orderBy: { position: 'asc' },
        select: { id: true, name: true, state: true },
      },
    },
  });
}

export async function customerForWork(scope: TenantScope, id: string) {
  const grant = await authorize(scope, 'customer.view');
  const contact = await scope.tx.contact.findFirst({
    where: { ...limitTo(grant), id: z.uuid().parse(id), deletedAt: null, mergedIntoId: null },
    select: { id: true, branchId: true, ownerId: true },
  });
  if (!contact) throw new AppError('not_found');
  return contact;
}

const dealInput = z.strictObject({
  title,
  contactId: z.uuid(),
  pipelineId: z.uuid(),
  amount: z.string().max(100),
  currency: z.string().refine(isCurrency),
  expectedOn: z.string().refine(isDay).optional(),
});
export async function createDeal(scope: TenantScope, raw: z.input<typeof dealInput>) {
  const { grant } = await startWork(scope, 'deal.edit');
  const data = dealInput.parse(raw);
  const { branchId, ownerId } = onlyAllowed(grant, await customerForWork(scope, data.contactId));
  await requireOpenCustomer(scope, data.contactId);
  if (!isCurrency(data.currency)) throw new AppError('crm.invalid');
  const price = parseMoney(data.amount, data.currency);
  if (!price.ok) throw new AppError('crm.invalid');
  const { tx, businessId } = scope;
  const stage = await tx.pipelineStage.findFirst({
    where: {
      pipelineId: data.pipelineId,
      state: 'open',
      deletedAt: null,
      pipeline: { deletedAt: null },
    },
    orderBy: { position: 'asc' },
    select: { id: true },
  });
  if (!stage) throw new AppError('not_found');
  const item = await tx.deal.create({
    data: {
      title: data.title,
      contactId: data.contactId,
      businessId,
      branchId,
      ownerId,
      stageId: stage.id,
      value: price.money.amount,
      currency: data.currency,
      expectedOn: data.expectedOn ? new Date(data.expectedOn) : null,
    },
    select: { id: true, version: true },
  });
  await tx.dealHistory.createMany({
    data: [{ businessId, dealId: item.id, actorId: scope.actor.id, stageId: stage.id, version: 1 }],
  });
  await writeAudit(scope, {
    action: 'deal.create',
    targetType: 'Deal',
    targetId: item.id,
    after: { stageId: stage.id, version: 1 },
  });
  await announce(scope, 'deal.created', item.id);
  return item;
}

const transition = z.strictObject({
  id: z.uuid(),
  version: z.int().positive(),
  stageId: z.uuid(),
  reason: title.optional(),
});
export async function moveDeal(scope: TenantScope, raw: z.input<typeof transition>) {
  const { grant } = await startWork(scope, 'deal.edit');
  const { id, version, stageId, reason } = transition.parse(raw);
  const { tx, businessId } = scope;
  const row = await tx.deal.findFirst({
    where: { ...limitTo(grant), id, deletedAt: null },
    select: { stageId: true, version: true, stage: { select: { pipelineId: true } } },
  });
  if (!row) throw new AppError('not_found');
  if (row.version !== version) throw new AppError('crm.conflict');
  if (row.stageId === stageId) return version;
  const stage = await tx.pipelineStage.findFirst({
    where: { id: stageId, pipelineId: row.stage.pipelineId, deletedAt: null },
    select: { state: true },
  });
  if (!stage) throw new AppError('not_found');
  if (stage.state === 'lost' && !reason) throw new AppError('crm.loss_reason');
  const lossReason = stage.state === 'lost' ? reason! : null;
  const changed = await tx.deal.updateMany({
    where: { ...limitTo(grant), id, version, deletedAt: null },
    data: { stageId, lossReason, version: { increment: 1 }, updatedAt: await databaseNow(tx) },
  });
  if (!changed.count) throw new AppError('crm.conflict');
  await tx.dealHistory.createMany({
    data: [
      {
        businessId,
        dealId: id,
        actorId: scope.actor.id,
        stageId,
        version: version + 1,
        reason: lossReason,
      },
    ],
  });
  await writeAudit(scope, {
    action: 'deal.move',
    targetType: 'Deal',
    targetId: id,
    before: { stageId: row.stageId, version },
    after: { stageId, version: version + 1 },
  });
  await announce(scope, 'deal.moved', id, version + 1);
  if (stage.state !== 'open')
    await announce(scope, stage.state === 'won' ? 'deal.won' : 'deal.lost', id, version + 1);
  return version + 1;
}

export async function board(scope: TenantScope, pipelineId: string, before?: string) {
  const grant = await authorize(scope, 'deal.view');
  const rows = await scope.tx.deal.findMany({
    where: {
      ...limitTo(grant),
      stage: { pipelineId: z.uuid().parse(pipelineId), deletedAt: null },
      deletedAt: null,
      ...(before ? { id: { lt: z.uuid().parse(before) } } : {}),
    },
    orderBy: { id: 'desc' },
    take: 100,
    select: {
      id: true,
      title: true,
      version: true,
      contactId: true,
      stageId: true,
      value: true,
      currency: true,
      expectedOn: true,
      lossReason: true,
      history: {
        select: { version: true, stageId: true, reason: true, createdAt: true },
        orderBy: { version: 'desc' },
        take: 10,
      },
    },
  });
  return linkCustomers(scope, rows);
}

export async function linkCustomers<T extends { contactId: string }>(
  scope: TenantScope,
  rows: T[],
) {
  const grant = grantOf(await accessOf(scope), 'customer.view');
  const where = grant ? { ...limitTo(grant), deletedAt: null } : null;
  const byId = new Map<string, { id: string; name: string }>();
  if (where && rows.length) {
    const visible = await scope.tx.contact.findMany({
      where: { ...where, id: { in: rows.map((r) => r.contactId) } },
      select: { id: true, name: true, mergedIntoId: true },
    });
    const parents = visible.flatMap((c) => (c.mergedIntoId ? [c.mergedIntoId] : []));
    if (parents.length) {
      const linked = await scope.tx.contact.findMany({
        where: { ...where, id: { in: parents }, mergedIntoId: null },
        select: { id: true, name: true },
      });
      for (const row of linked) byId.set(row.id, row);
    }
    for (const c of visible) {
      const person = c.mergedIntoId ? byId.get(c.mergedIntoId) : { id: c.id, name: c.name };
      if (person) byId.set(c.id, person);
    }
  }
  return rows.map(({ contactId, ...row }) => ({ ...row, customer: byId.get(contactId) ?? null }));
}

// A reversible merge leaves foreign keys on the original record. Each type of work
// also has its own grant, which may be narrower than visibility of the customer.
export async function linkedWork(scope: TenantScope, id: string) {
  await customerForWork(scope, id);
  const access = await accessOf(scope);
  const customer = await authorize(scope, 'customer.view');
  const deal = grantOf(access, 'deal.view');
  const task = grantOf(access, 'task.view');
  const contact = { ...limitTo(customer), deletedAt: null, OR: [{ id }, { mergedIntoId: id }] };
  const deals = deal
    ? await scope.tx.deal.findMany({
        where: { ...limitTo(deal), contact, deletedAt: null },
        orderBy: { id: 'desc' },
        take: 50,
        select: {
          id: true,
          title: true,
          contactId: true,
          stage: { select: { name: true, pipelineId: true } },
        },
      })
    : [];
  const tasks = task
    ? await scope.tx.task.findMany({
        where: { ...limitTo(task), contact, deletedAt: null },
        orderBy: { dueAt: 'desc' },
        take: 50,
        select: { id: true, title: true, dueAt: true, completedAt: true },
      })
    : [];
  return { deals, tasks };
}
