import { z } from 'zod';
import { writeAudit } from '@/lib/audit';
import { requireModule } from '@/lib/business/modules';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { EVENT_NAMES, EVENT_TYPES, isEventType, type EventType } from '@/lib/events';
import { limitOf } from '@/lib/plans/limits';
import { startReading, startWork } from '@/lib/staff/work';
import { cleanLine } from '@/lib/text/normalize';
import { fits, isAction, steps as stepsSchema, type Step } from './schema';

export { stopAutomation, startRuns, runOn, testRun, RUN_TOPIC } from './run';

const content = z.strictObject({
  name: z.string().max(400).transform(cleanLine).pipe(z.string().min(1).max(100)),
  trigger: z.enum(EVENT_NAMES),
  steps: stepsSchema,
});
export type AutomationInput = z.input<typeof content>;

const MOST = 200;

function check(raw: AutomationInput) {
  const read = content.safeParse(raw);
  if (!read.success) throw new AppError('automation.content');
  const { subject } = EVENT_TYPES[read.data.trigger];
  if (!read.data.steps.every((one) => fits(one, subject))) throw new AppError('automation.fit');
  // Something has to happen, and after a last wait or question nothing would.
  if (!isAction(read.data.steps.at(-1)!)) throw new AppError('automation.end');
  return read.data;
}
type Checked = ReturnType<typeof check>;

const addVersion = (
  { tx, businessId, actor }: TenantScope,
  automationId: string,
  round: number,
  { trigger, steps }: Pick<Checked, 'trigger' | 'steps'>,
) =>
  tx.automationVersion.create({
    data: {
      businessId,
      automationId,
      round,
      trigger,
      settings: {},
      steps,
      actorType: actor.type,
      actorId: actor.id,
    },
  });

/** A new one is off. It runs with the rights of whoever switches it on. */
export async function createAutomation(s: TenantScope, raw: AutomationInput) {
  await startWork(s, 'automation.edit');
  const data = check(raw);
  if ((await s.tx.automation.count({ where: { deletedAt: null } })) >= MOST)
    throw new AppError('automation.too_many');
  const row = await s.tx.automation.create({
    data: {
      businessId: s.businessId,
      runnerId: s.actor.id,
      name: data.name,
      trigger: data.trigger,
    },
  });
  await addVersion(s, row.id, 1, data);
  await writeAudit(s, {
    action: 'automation.create',
    targetType: 'Automation',
    targetId: row.id,
    after: { name: data.name, trigger: data.trigger },
  });
  return row;
}

async function open(s: TenantScope, id: string, version?: number) {
  const row = z.uuid().safeParse(id).success
    ? await s.tx.automation.findFirst({ where: { id, deletedAt: null } })
    : null;
  if (!row) throw new AppError('not_found');
  if (version !== undefined && row.version !== version) throw new AppError('crm.conflict');
  return row;
}

/** Every change is a new round. Runs that have begun finish with the round they began with. */
export async function editAutomation(
  s: TenantScope,
  { id, version, ...raw }: AutomationInput & { id: string; version: number },
) {
  await startWork(s, 'automation.edit');
  const row = await open(s, id, version);
  const data = check(raw);
  const round = row.round + 1;
  await addVersion(s, id, round, data);
  const changed = await s.tx.automation.update({
    where: { id },
    data: {
      name: data.name,
      trigger: data.trigger,
      round,
      // Whoever changes what it does also lends it the rights.
      runnerId: s.actor.id,
      version: { increment: 1 },
    },
  });
  await writeAudit(s, {
    action: 'automation.edit',
    targetType: 'Automation',
    targetId: id,
    before: { round: row.round },
    after: { round, name: data.name, trigger: data.trigger },
  });
  return changed;
}

export async function switchAutomation(
  s: TenantScope,
  { id, version, on }: { id: string; version: number; on: boolean },
) {
  await startWork(s, 'automation.edit');
  const row = await open(s, id, version);
  if (on) {
    const { module } = EVENT_TYPES[row.trigger as EventType];
    if (module) await requireModule(s, module);
    const limit = await limitOf(s, 'automations');
    const others = await s.tx.automation.count({
      where: { status: 'on', deletedAt: null, NOT: { id } },
    });
    if (limit !== null && others >= limit) throw new AppError('plan.automations_full');
  }
  await s.tx.automation.update({
    where: { id },
    data: {
      status: on ? 'on' : 'off',
      stopReason: null,
      stoppedAt: null,
      ...(on ? { runnerId: s.actor.id } : {}),
      version: { increment: 1 },
    },
  });
  await writeAudit(s, {
    action: on ? 'automation.on' : 'automation.off',
    targetType: 'Automation',
    targetId: id,
    before: { status: row.status },
    after: { status: on ? 'on' : 'off' },
  });
}

export async function removeAutomation(s: TenantScope, id: string, version: number) {
  await startWork(s, 'automation.edit');
  const row = await open(s, id, version);
  await s.tx.automation.update({
    where: { id },
    data: { status: 'off', stopReason: null, deletedAt: new Date(), version: { increment: 1 } },
  });
  await writeAudit(s, {
    action: 'automation.delete',
    targetType: 'Automation',
    targetId: id,
    before: { name: row.name },
  });
}

export async function automations(s: TenantScope) {
  await startReading(s, 'automation.edit');
  const rows = await s.tx.automation.findMany({
    where: { deletedAt: null },
    orderBy: { id: 'desc' },
    take: MOST,
    include: {
      runs: { orderBy: { id: 'desc' }, take: 1, select: { createdAt: true, state: true } },
    },
  });
  return {
    rows: rows.flatMap((row) =>
      isEventType(row.trigger) ? [{ ...row, trigger: row.trigger }] : [],
    ),
    limit: await limitOf(s, 'automations'),
    on: rows.filter(({ status }) => status === 'on').length,
  };
}

export async function automationById(s: TenantScope, id: string) {
  await startReading(s, 'automation.edit');
  const row = await open(s, id);
  const versions = await s.tx.automationVersion.findMany({
    where: { automationId: id },
    orderBy: { round: 'desc' },
    take: 50,
  });
  const runs = await s.tx.automationRun.findMany({
    where: { automationId: id },
    orderBy: { id: 'desc' },
    take: 50,
  });
  const runner = await s.tx.membership.findFirst({
    where: { userId: row.runnerId },
    select: { user: { select: { name: true } } },
  });
  return {
    ...row,
    trigger: row.trigger as EventType,
    steps: stepsSchema.parse(versions[0]!.steps) as Step[],
    runner: runner?.user.name ?? null,
    versions,
    runs,
  };
}

/** The steps of an earlier round, as a new round. */
export async function restoreVersion(
  s: TenantScope,
  { id, version, round }: { id: string; version: number; round: number },
) {
  await startWork(s, 'automation.edit');
  const row = await open(s, id, version);
  const old = await s.tx.automationVersion.findFirst({ where: { automationId: id, round } });
  if (!old) throw new AppError('not_found');
  return editAutomation(s, {
    id,
    version,
    name: row.name,
    trigger: old.trigger as EventType,
    steps: stepsSchema.parse(old.steps),
  });
}
