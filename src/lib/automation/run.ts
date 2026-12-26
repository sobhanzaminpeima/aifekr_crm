import { accessOf, authorize } from '@/lib/access';
import { limitTo } from '@/lib/access/records';
import { propose } from '@/lib/agents/actions';
import { raiseAlert } from '@/lib/alerts';
import { writeAudit } from '@/lib/audit';
import { lockBusiness } from '@/lib/business/lock';
import { activity, addNote } from '@/lib/crm/history';
import { moveDeal } from '@/lib/crm/sales';
import { createTask } from '@/lib/crm/tasks';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import {
  EVENT_TYPES,
  inChain,
  type EventType,
  type Happened,
  type SubjectKind,
} from '@/lib/events';
import { enqueue } from '@/lib/outbox';
import { ownersOf } from '@/lib/pilot/owners';
import { refusesUnasked } from '@/lib/channels/follow';
import { requireOpenCustomer } from '@/lib/plans/limits';
import { startReading } from '@/lib/staff/work';
import { factsOf, fill, holds, type Facts } from './facts';
import { isAction, logOf, steps as stepsSchema, type ActionStep, type LogLine } from './schema';

export const RUN_TOPIC = 'automation.run';
type Run = <T>(fn: (s: TenantScope) => Promise<T>) => Promise<T>;

/** What nobody wants from an automation. Reaching one of them is a mistake in how it is built. */
export const LIMITS_OF_RUNS = { chain: 5, anHour: 300, subjectADay: 5 } as const;

const as = (s: TenantScope, userId: string): TenantScope => ({
  ...s,
  actor: { type: 'user', id: userId },
});

/** Switches it off and says so, to whoever switched it on and to the owners. */
export async function stopAutomation(s: TenantScope, id: string, reason: string) {
  await lockBusiness(s);
  const row = await s.tx.automation.findFirst({ where: { id, deletedAt: null } });
  if (!row || row.status !== 'on') return;
  await s.tx.automation.update({
    where: { id },
    data: {
      status: 'stopped',
      stopReason: reason,
      stoppedAt: await databaseNow(s.tx),
      version: { increment: 1 },
    },
  });
  for (const userId of new Set([row.runnerId, ...(await ownersOf(s))]))
    await raiseAlert(s, userId, 'automation_stopped', { name: row.name, reason });
  await writeAudit(s, {
    action: 'automation.stopped',
    targetType: 'Automation',
    targetId: id,
    after: { reason },
  });
}

/** One event begins one run of each automation that waits for it, also when it arrives twice. */
export async function startRuns(s: TenantScope, event: Happened): Promise<void> {
  await lockBusiness(s);
  const { tx, businessId } = s;
  const waiting = await tx.automation.findMany({
    where: { status: 'on', trigger: event.type, deletedAt: null },
    orderBy: { id: 'asc' },
  });
  const now = await databaseNow(tx);
  const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
  for (const { id: automationId, round } of waiting) {
    const mine = { automationId, isTest: false };
    if (await tx.automationRun.count({ where: { ...mine, eventKey: event.key } })) continue;
    const often = await tx.automationRun.count({
      where: { ...mine, createdAt: { gt: ago(1) } },
    });
    const same = await tx.automationRun.count({
      where: { ...mine, subjectKey: event.id, createdAt: { gt: ago(24) } },
    });
    const isTooMuch = often >= LIMITS_OF_RUNS.anHour;
    const isRepeated = same >= LIMITS_OF_RUNS.subjectADay;
    const { id } = await tx.automationRun.create({
      data: {
        businessId,
        automationId,
        round,
        eventKey: event.key,
        subject: { type: event.type, id: event.id },
        subjectKey: event.id,
        chain: event.chain,
        ...(isTooMuch
          ? { state: 'stopped', reason: 'rate' }
          : isRepeated
            ? { state: 'skipped', reason: 'often' }
            : {}),
      },
      select: { id: true },
    });
    if (isTooMuch) await stopAutomation(s, automationId, 'rate');
    else if (!isRepeated)
      await enqueue(s, { topic: RUN_TOPIC, payload: { id }, idempotencyKey: `${id}:0` });
  }
}

/** Does the steps until the end or the next wait. Each step is one transaction, so it happens once. */
export async function runOn(run: Run, id: string): Promise<void> {
  for (;;) {
    const now = await run((s) => nextStep(s, id)).catch(async (error: unknown) => {
      if (!(error instanceof AppError)) throw error;
      await run((s) => refused(s, id, error.code));
      return 'over' as const;
    });
    if (now === 'over') return;
  }
}

/** The step did not work. What it had begun is taken back already. */
async function refused(s: TenantScope, id: string, reason: string) {
  await lockBusiness(s);
  const row = await s.tx.automationRun.findFirst({ where: { id, state: 'waiting' } });
  if (!row) return;
  const { steps } = await stepsOf(s, row);
  await finish(s, row, 'failed', reason, {
    step: row.step,
    do: steps[row.step]!.do,
    what: 'refused',
    at: (await databaseNow(s.tx)).toISOString(),
    reason,
  });
  // It has lost the right to work at all: every other run would fail in the same way.
  const { runnerId } = await s.tx.automation.findUniqueOrThrow({ where: { id: row.automationId } });
  const access = await accessOf(as(s, runnerId));
  if (!access?.actions.has('automation.edit')) await stopAutomation(s, row.automationId, 'runner');
}

type RunRow = NonNullable<Awaited<ReturnType<TenantScope['tx']['automationRun']['findFirst']>>>;
const stepsOf = async ({ tx }: TenantScope, { automationId, round }: RunRow) => {
  const version = await tx.automationVersion.findFirstOrThrow({ where: { automationId, round } });
  return { steps: stepsSchema.parse(version.steps) };
};
const subjectOf = (row: RunRow) => row.subject as { type: EventType; id: string };
const kindOf = (row: RunRow): SubjectKind => EVENT_TYPES[subjectOf(row).type].subject;

async function finish(
  s: TenantScope,
  row: RunRow,
  state: 'done' | 'skipped' | 'failed' | 'stopped',
  reason: string | null,
  line?: LogLine,
) {
  await s.tx.automationRun.update({
    where: { id: row.id },
    data: {
      state,
      reason,
      resumeAt: null,
      log: [...logOf(row.log), ...(line ? [line] : [])],
      version: { increment: 1 },
    },
  });
  return 'over' as const;
}

async function nextStep(s: TenantScope, id: string): Promise<'on' | 'over'> {
  await lockBusiness(s);
  const { tx } = s;
  const row = await tx.automationRun.findFirst({ where: { id, state: 'waiting' } });
  if (!row) return 'over';
  const now = await databaseNow(tx);
  if (row.resumeAt && row.resumeAt > now) return 'over';
  const automation = await tx.automation.findUniqueOrThrow({ where: { id: row.automationId } });
  // Switched off while it waited: nothing more happens.
  if (automation.status !== 'on' || automation.deletedAt) return finish(s, row, 'stopped', 'off');
  const { steps } = await stepsOf(s, row);
  const one = steps[row.step];
  if (!one) return finish(s, row, 'done', null);
  const at = now.toISOString();
  const go = async (line: LogLine, resumeAt: Date | null = null) => {
    await tx.automationRun.update({
      where: { id },
      data: {
        step: row.step + 1,
        resumeAt,
        log: [...logOf(row.log), line],
        version: { increment: 1 },
      },
    });
    return 'on' as const;
  };
  if (one.do === 'wait') {
    const until = new Date(now.getTime() + one.minutes * 60_000);
    await go({ step: row.step, do: 'wait', what: 'waits', at }, until);
    await enqueue(
      s,
      { topic: RUN_TOPIC, payload: { id }, idempotencyKey: `${id}:${row.step + 1}` },
      until,
    );
    return 'over';
  }
  const runner = as(s, automation.runnerId);
  const { id: subjectId } = subjectOf(row);
  const facts = await factsOf(runner, kindOf(row), subjectId);
  if (!facts) return finish(s, row, 'skipped', 'gone');
  if (one.do === 'if') {
    const yes = holds(one, facts);
    const line: LogLine = { step: row.step, do: 'if', what: yes ? 'yes' : 'no', at };
    return yes ? go(line) : finish(s, row, 'skipped', 'condition', line);
  }
  // It has led to itself, or to a long row of others. The questions before were answered with yes, so
  // it would go on without an end.
  const isLoop = row.chain.includes(automation.id);
  if (isLoop || row.chain.length >= LIMITS_OF_RUNS.chain) {
    const reason = isLoop ? 'loop' : 'chain';
    await stopAutomation(s, automation.id, reason);
    return finish(s, row, 'stopped', reason, {
      step: row.step,
      do: one.do,
      what: 'refused',
      at,
      reason,
    });
  }
  const made = await inChain([...row.chain, automation.id], () =>
    act(runner, one, facts, { automation, key: `${id}:${row.step}`, now }),
  );
  return go({ step: row.step, do: one.do, what: 'done', at, ...(made ? { id: made } : {}) });
}

/** One action, through the same service that a person uses, with the rights of the runner. */
async function act(
  s: TenantScope,
  one: ActionStep,
  facts: Facts,
  { automation, key, now }: { automation: { name: string }; key: string; now: Date },
): Promise<string | undefined> {
  const { contactId } = facts;
  if (one.do === 'tell') {
    const to = one.to === 'owner' ? facts.ownerId : s.actor.id;
    await raiseAlert(s, to, 'automation_note', {
      name: automation.name,
      text: fill(one.text, facts).slice(0, 300),
    });
    return undefined;
  }
  if (one.do === 'move') {
    if (facts.stageId === one.stageId) return undefined;
    await moveDeal(s, {
      id: facts.id,
      version: facts.version,
      stageId: one.stageId,
      reason: automation.name,
    });
    return facts.id;
  }
  if (!contactId) throw new AppError('automation.no_customer');
  switch (one.do) {
    case 'task':
      return (
        await createTask(s, {
          contactId,
          title: fill(one.title, facts).slice(0, 200),
          dueAt: new Date(now.getTime() + one.days * 86_400_000),
        })
      ).id;
    case 'note':
      await addNote(s, contactId, fill(one.text, facts));
      return contactId;
    case 'add_tag':
      await addTag(s, contactId, one.tag);
      return contactId;
    case 'message': {
      const chat = await openChat(s, contactId, facts);
      if (!chat) throw new AppError('automation.no_chat');
      const slip = await propose(
        s,
        {
          agent: 'followup',
          eventKey: `auto:${key}`,
          reason: automation.name.slice(0, 200),
          source: 'automation',
          payload: { tool: 'message', conversationId: chat, body: fill(one.text, facts) },
        },
        LONG_SLIP,
      );
      return slip.id;
    }
  }
}
/** Work of the night waits for the morning. */
export const LONG_SLIP = 48 * 3_600_000;

/** The chat where this customer wrote last, and where we may write now. */
export async function openChat(
  s: TenantScope,
  contactId: string,
  facts?: Pick<Facts, 'kind' | 'id'>,
) {
  if (facts?.kind === 'conversation') return facts.id;
  const row = await s.tx.conversation.findFirst({
    where: {
      contact: { OR: [{ id: contactId }, { mergedIntoId: contactId }] },
      deletedAt: null,
      humanOnly: false,
      optedOut: false,
      connection: { enabled: true, deletedAt: null },
    },
    orderBy: { lastInbound: 'desc' },
    select: { id: true },
  });
  // Whoever said "stop" in one chat is not written to in another.
  return row && !(await refusesUnasked(s, row.id)) ? row.id : null;
}

const MOST_TAGS = 20;
async function addTag(s: TenantScope, contactId: string, tag: string) {
  const grant = await authorize(s, 'customer.edit');
  await requireOpenCustomer(s, contactId);
  const row = await s.tx.contact.findFirst({
    where: { ...limitTo(grant), id: contactId, deletedAt: null, mergedIntoId: null },
    select: { tags: true, version: true },
  });
  if (!row) throw new AppError('not_found');
  if (row.tags.includes(tag)) return;
  if (row.tags.length >= MOST_TAGS) throw new AppError('automation.tags_full');
  await s.tx.contact.update({
    where: { id: contactId },
    data: { tags: [...row.tags, tag], version: { increment: 1 } },
  });
  await activity(s, contactId, 'update');
  await writeAudit(s, {
    action: 'contact.update',
    targetType: 'Contact',
    targetId: contactId,
    before: { version: row.version },
    after: { version: row.version + 1, tag },
  });
}

const LATEST = {
  customer: 'contact',
  deal: 'deal',
  task: 'task',
  conversation: 'conversation',
  order: 'order',
  invoice: 'invoice',
} as const satisfies Record<SubjectKind, string>;
/** The newest subject of this trigger that the person may see, for a test without a choice. */
async function newest(s: TenantScope, type: EventType): Promise<Facts | null> {
  const kind = EVENT_TYPES[type].subject;
  const grant = await authorize(s, `${kind}.view`);
  const options = {
    where: {
      ...limitTo(grant),
      ...(kind === 'order' ? {} : kind === 'invoice' ? { status: 'issued' } : { deletedAt: null }),
    },
    orderBy: { id: 'desc' },
    select: { id: true },
  };
  const table = s.tx[LATEST[kind]] as unknown as {
    findFirst: (query: typeof options) => Promise<{ id: string } | null>;
  };
  const row = await table.findFirst(options);
  return row && factsOf(s, kind, row.id);
}

/** What it would do with the newest subject. Nothing is written besides the result. */
export async function testRun(s: TenantScope, id: string) {
  await startReading(s, 'automation.edit');
  const automation = await s.tx.automation.findFirst({ where: { id, deletedAt: null } });
  if (!automation) throw new AppError('not_found');
  const { round, trigger } = automation;
  const version = await s.tx.automationVersion.findFirstOrThrow({
    where: { automationId: id, round },
  });
  const facts = await newest(s, trigger as EventType);
  if (!facts) throw new AppError('automation.nothing_to_test');
  const at = (await databaseNow(s.tx)).toISOString();
  const log: LogLine[] = [];
  let state = 'done';
  for (const [step, one] of stepsSchema.parse(version.steps).entries()) {
    if (one.do === 'if') {
      const yes = holds(one, facts);
      log.push({ step, do: 'if', what: yes ? 'yes' : 'no', at });
      if (yes) continue;
      state = 'skipped';
      break;
    }
    const reason = !isAction(one) ? null : await wouldFail(s, one, facts);
    log.push({
      step,
      do: one.do,
      what: one.do === 'wait' ? 'waits' : reason ? 'refused' : 'would',
      at,
      ...(reason ? { reason } : {}),
    });
    if (!reason) continue;
    state = 'failed';
    break;
  }
  const row = await s.tx.automationRun.create({
    data: {
      businessId: s.businessId,
      automationId: id,
      round,
      eventKey: `test:${crypto.randomUUID()}`,
      subject: { type: trigger, id: facts.id },
      subjectKey: facts.id,
      state,
      reason: state === 'skipped' ? 'condition' : (log.at(-1)?.reason ?? null),
      log,
      isTest: true,
    },
  });
  return { ...row, customer: facts.customer };
}
async function wouldFail(s: TenantScope, one: ActionStep, facts: Facts): Promise<string | null> {
  if (one.do === 'tell' || one.do === 'move') return null;
  if (!facts.contactId) return 'automation.no_customer';
  if (one.do === 'message' && !(await openChat(s, facts.contactId, facts)))
    return 'automation.no_chat';
  return null;
}
