import { selectRelease, baseline } from './release';
import { z } from 'zod';
import { hashToken, newToken } from '@/lib/accounts/token';
import { authorize, allows } from '@/lib/access';
import { onlyAllowed } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import { startReading, startWork } from '@/lib/staff/work';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { createTask } from '@/lib/crm/tasks';
import { createDeal, customerForWork, title } from '@/lib/crm/sales';
import { addNote } from '@/lib/crm/history';
import { reply } from '@/lib/channels/delivery';
import { requireModule } from '@/lib/business/modules';
import { orderLines } from '@/lib/shop/common';
import { writeOrder } from '@/lib/shop/orders';
import { quote } from '@/lib/shop/quote';
import { cleanText } from '@/lib/text/normalize';

export const agents = z.enum([
  'setup',
  'lead',
  'responder',
  'recorder',
  'sales',
  'followup',
  'adviser',
]);
const level = z.enum(['suggest', 'approve', 'auto']);
type Level = z.infer<typeof level>;
const text = z.string().max(4000).transform(cleanText).pipe(z.string().min(1));
export const tools = {
  task: { permission: 'task.edit', risk: 'low', reversible: true },
  note: { permission: 'customer.edit', risk: 'low', reversible: false },
  deal: { permission: 'deal.edit', risk: 'high', reversible: false },
  message: { permission: 'conversation.reply', risk: 'high', reversible: false },
  /** Only a draft. It holds no goods and asks for no money until a person places it. */
  order: { permission: 'order.edit', risk: 'high', reversible: false },
} as const;
export const command = z.discriminatedUnion('tool', [
  z.strictObject({ tool: z.literal('task'), contactId: z.uuid(), title, dueAt: z.iso.datetime() }),
  z.strictObject({ tool: z.literal('note'), contactId: z.uuid(), body: text }),
  z.strictObject({
    tool: z.literal('deal'),
    contactId: z.uuid(),
    title,
    pipelineId: z.uuid(),
    amount: z.string().regex(/^\d{1,16}$/),
    currency: z.enum(['IRR', 'USD']),
  }),
  z.strictObject({ tool: z.literal('message'), conversationId: z.uuid(), body: text }),
  z.strictObject({
    tool: z.literal('order'),
    contactId: z.uuid(),
    /** The note of the order. */
    title,
    lines: orderLines,
    /** As the tool build_cart has said it. Another one is refused: it was made up, or is old. */
    total: z.string().regex(/^\d{1,16}$/),
  }),
]);
export type Command = z.infer<typeof command>;
export function effectiveLevel(
  levels: readonly Level[],
  risk: 'low' | 'high' | 'read' | 'forbidden_auto',
): Level {
  if (!levels.length || levels.includes('suggest')) return 'suggest';
  if (levels.includes('approve') || risk === 'high' || risk === 'forbidden_auto') return 'approve';
  return 'auto';
}
export const policyInput = z.strictObject({
  name: z.union([agents, z.literal('all')]),
  stopped: z.boolean(),
  level,
  monthlyCap: z.int().min(0).max(1000000),
});
export async function setPolicy(s: TenantScope, input: z.input<typeof policyInput>) {
  const { access } = await startWork(s, 'agent.edit');
  const data = policyInput.parse(input);
  const previous = await s.tx.agentPolicy.findFirst({ where: { name: data.name } });
  if (access.role !== 'owner' && (!data.stopped || data.level !== 'suggest'))
    throw new AppError('access.denied');
  const policy = await s.tx.agentPolicy.upsert({
    where: { businessId_name: { businessId: s.businessId, name: data.name } },
    create: { ...data, businessId: s.businessId },
    update: {
      level: data.level,
      stopped: data.stopped,
      monthlyCap: data.monthlyCap,
      version: { increment: 1 },
    },
  });
  await writeAudit(s, {
    action: 'agent.policy',
    targetType: 'AgentPolicy',
    targetId: policy.id,
    before: previous ? { version: previous.version } : undefined,
    after: data,
  });
}
export async function controls(s: TenantScope, agent: string) {
  agents.parse(agent);
  const policies = await s.tx.agentPolicy.findMany({ where: { name: { in: ['all', agent] } } });
  const platform = await s.tx.platformSetting.findMany({
    where: {
      name: {
        in: [
          'agents.all',
          'agents.' + agent,
          'agents.business.' +
            s.businessId
              .replaceAll('-', '')
              .replace(/[0-9]/g, (n) => String.fromCharCode(103 + Number(n))),
        ],
      },
    },
  });
  const releases = platform
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((r) => ({ name: r.name, ...selectRelease(r.value, s.businessId) }));
  const revision = releases.length
    ? '.' + hashToken(JSON.stringify(releases.map((r) => r.revision)))
    : '';
  const active =
    releases.find((r) => r.name === 'agents.' + agent) ??
    releases.find((r) => r.name === 'agents.all') ??
    baseline;
  const budget = Math.min(active.budget, ...releases.map((r) => r.budget));
  const stopped = policies.some((p) => p.stopped) || releases.some((r) => r.stopped);
  const levels: Level[] = ['all', agent].map((name) =>
    level.parse(policies.find((p) => p.name === name)?.level ?? 'approve'),
  );
  const cap = Math.min(
    ...['all', agent].map((name) => policies.find((p) => p.name === name)?.monthlyCap ?? 100),
  );
  return {
    revision,
    route: active.route,
    budget,
    stopped,
    levels: ['approve' as const, ...levels, ...releases.map((r) => r.ceiling)],
    cap,
  };
}
/** Are these goods sold now, and is this what they cost? Null when everything fits. */
async function misfit(s: TenantScope, data: Command): Promise<'gone' | 'price_changed' | null> {
  if (data.tool !== 'order') return null;
  const found = await quote(s, data.lines);
  if (found.gone.length > 0) return 'gone';
  return found.total === BigInt(data.total) ? null : 'price_changed';
}
async function target(s: TenantScope, data: Command) {
  const grant = await authorize(s, tools[data.tool].permission);
  if (data.tool === 'order') await requireModule(s, 'shop');
  if (data.tool === 'message') {
    const view = await authorize(s, 'conversation.view');
    const row = onlyAllowed(
      grant,
      onlyAllowed(
        view,
        await s.tx.conversation.findFirst({ where: { id: data.conversationId, deletedAt: null } }),
      ),
    );
    if (row.humanOnly || row.optedOut) throw new AppError('access.denied');
    return row.version;
  }
  const view = await authorize(s, 'customer.view');
  const row = onlyAllowed(
    grant,
    onlyAllowed(
      view,
      await s.tx.contact.findFirst({
        where: { id: data.contactId, mergedIntoId: null, deletedAt: null },
      }),
    ),
  );
  return row.version;
}
const proposal = z.strictObject({
  agent: agents,
  eventKey: z.string().min(1).max(160),
  payload: command,
  reason: title,
  source: title,
});
function fingerprint(
  business: string,
  agent: string,
  user: string,
  version: number,
  payload: Command,
  expiry: Date,
) {
  return hashToken(
    JSON.stringify([business, agent, user, version, command.parse(payload), expiry.toISOString()]),
  );
}
export async function propose(
  s: TenantScope,
  raw: z.input<typeof proposal>,
  lifetime = 30 * 60000,
) {
  await startWork(s, 'agent.edit');
  const data = proposal.parse(raw);
  const { businessId, tx } = s;
  const control = await controls(s, data.agent);
  if (control.stopped || !control.cap) throw new AppError('agent.stopped');
  const targetVersion = await target(s, data.payload);
  const wrong = await misfit(s, data.payload);
  if (wrong) throw new AppError(`shop.${wrong}`);
  const previous = await tx.agentRequest.findFirst({ where: { eventKey: data.eventKey } });
  if (previous) {
    if (
      previous.userId !== s.actor.id ||
      previous.agent !== data.agent ||
      JSON.stringify(command.parse(previous.payload)) !== JSON.stringify(data.payload)
    )
      throw new AppError('crm.conflict');
    return previous;
  }
  const expiresAt = new Date(
    (await databaseNow(tx)).getTime() +
      z
        .int()
        .positive()
        .max(30 * 60000)
        .parse(lifetime),
  );
  const digest =
    fingerprint(businessId, data.agent, s.actor.id, targetVersion, data.payload, expiresAt) +
    control.revision;
  const risk = tools[data.payload.tool].risk;
  const effective = effectiveLevel(
    [...control.levels, data.payload.tool === 'task' ? 'auto' : 'approve'],
    risk,
  );
  const state = effective === 'auto' ? 'approved' : 'pending';
  const row = await tx.agentRequest.create({
    data: {
      ...data,
      businessId,
      userId: s.actor.id,
      targetVersion,
      expiresAt,
      digest,
      state,
      approvedBy: state === 'approved' ? s.actor.id : null,
    },
  });
  await writeAudit(s, {
    action: 'agent.propose',
    targetType: 'AgentRequest',
    targetId: row.id,
    after: { agent: data.agent, tool: data.payload.tool, state },
  });
  return row;
}
async function checked(s: TenantScope, id: string, digest: string) {
  const { access } = await startWork(s, 'agent.edit');
  const row = await s.tx.agentRequest.findFirst({
    where: { id: z.uuid().parse(id), deletedAt: null },
  });
  if (!row || row.digest !== digest || (access.role !== 'owner' && row.userId !== s.actor.id))
    throw new AppError('not_found');
  const payload = command.parse(row.payload);
  if (
    fingerprint(s.businessId, row.agent, row.userId, row.targetVersion, payload, row.expiresAt) !==
    row.digest.split('.')[0]
  )
    throw new AppError('crm.conflict');
  return { row, payload };
}
async function change(
  s: TenantScope,
  id: string,
  state: string,
  extra: { approvedBy?: string; outputId?: string } = {},
) {
  const row = await s.tx.agentRequest.update({
    where: { id },
    data: { state, buttonHash: null, version: { increment: 1 }, ...extra },
  });
  await writeAudit(s, {
    action: 'agent.transition',
    targetType: 'AgentRequest',
    targetId: id,
    after: { state, version: row.version },
  });
  return row;
}
async function validate(
  s: TenantScope,
  row: Awaited<ReturnType<typeof checked>>['row'],
  payload: Command,
) {
  if (row.expiresAt <= (await databaseNow(s.tx))) return 'expired';
  const control = await controls(s, row.agent);
  if (control.stopped || !control.cap) throw new AppError('agent.stopped');
  if (control.levels.includes('suggest')) throw new AppError('agent.stopped');
  if (row.digest !== row.digest.split('.')[0] + control.revision) return 'superseded';
  const initiator = { ...s, actor: { type: 'user' as const, id: row.userId } };
  await authorize(initiator, 'agent.edit');
  if (
    (await target(s, payload)) !== row.targetVersion ||
    (await target(initiator, payload)) !== row.targetVersion
  )
    return 'superseded';
  // Somebody has approved what stood there. At another price it has to be asked again.
  return (await misfit(s, payload)) ? 'superseded' : null;
}
export async function decide(s: TenantScope, id: string, digest: string, approve: boolean) {
  const { row, payload } = await checked(s, id, digest);
  if (row.state !== 'pending') return row;
  if (!approve) return change(s, id, 'rejected');
  const issue = await validate(s, row, payload);
  if (issue) return change(s, id, issue);
  return change(s, id, 'approved', { approvedBy: s.actor.id });
}
export async function execute(s: TenantScope, id: string, digest: string) {
  const { row, payload: p } = await checked(s, id, digest);
  if (row.state === 'done') return row;
  if (row.state !== 'approved' || row.approvedBy !== s.actor.id)
    throw new AppError('access.denied');
  const issue = await validate(s, row, p);
  if (issue) return change(s, id, issue);
  await change(s, id, 'executing');
  let outputId: string | undefined;
  switch (p.tool) {
    case 'task':
      outputId = (
        await createTask(s, { title: p.title, contactId: p.contactId, dueAt: new Date(p.dueAt) })
      ).id;
      break;
    case 'note':
      await addNote(s, p.contactId, p.body);
      break;
    case 'deal':
      outputId = (
        await createDeal(s, {
          contactId: p.contactId,
          pipelineId: p.pipelineId,
          title: p.title,
          amount: p.amount,
          currency: p.currency,
        })
      ).id;
      break;
    case 'message':
      outputId = await reply(s, { conversationId: p.conversationId, body: p.body, nonce: id });
      break;
    case 'order': {
      const contact = await customerForWork(s, p.contactId);
      const lines = p.lines;
      outputId = (
        await writeOrder(s, contact, 'agent', {
          lines,
          code: null,
          hand: null,
          place: false,
          total: BigInt(p.total),
          note: p.title,
        })
      ).id;
      break;
    }
  }
  return change(s, id, 'done', { outputId });
}
export async function undoTask(s: TenantScope, id: string, digest: string) {
  const { row, payload } = await checked(s, id, digest);
  if (row.state !== 'done' || payload.tool !== 'task' || !row.outputId)
    throw new AppError('crm.conflict');
  const grant = await authorize(s, 'task.edit');
  const task = onlyAllowed(
    grant,
    await s.tx.task.findFirst({
      where: { id: row.outputId, contactId: payload.contactId, deletedAt: null },
    }),
  );
  if (task.version !== 1 || task.completedAt) throw new AppError('crm.conflict');
  await s.tx.task.update({
    where: { id: task.id },
    data: { deletedAt: await databaseNow(s.tx), version: { increment: 1 } },
  });
  return change(s, id, 'undone');
}
export async function revise(s: TenantScope, id: string, digest: string, body: string) {
  const { row, payload } = await checked(s, id, digest);
  if (row.state !== 'pending' || (await validate(s, row, payload)))
    throw new AppError('crm.conflict');
  await change(s, id, 'superseded');
  return propose(s, {
    agent: agents.parse(row.agent),
    eventKey: newToken(),
    source: row.source,
    reason: row.reason,
    payload: 'body' in payload ? { ...payload, body } : { ...payload, title: body },
  });
}
export async function requests(s: TenantScope) {
  const { access } = await startReading(s, 'agent.view');
  if (!allows(access, 'agent.edit')) return [];
  const rows = await s.tx.agentRequest.findMany({
    where: { deletedAt: null, ...(access.role === 'owner' ? {} : { userId: s.actor.id }) },
    take: 50,
    orderBy: { id: 'desc' },
  });
  const visible = [];
  for (const row of rows) {
    const payload = command.parse(row.payload);
    try {
      await target(s, payload);
    } catch (e) {
      if (e instanceof AppError) continue;
      throw e;
    }
    visible.push({ ...row, payload });
  }
  return visible;
}
