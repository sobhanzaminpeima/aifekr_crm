import { z } from 'zod';
import { databaseNow, type TenantScope } from '@/lib/db';
import { readThread } from '@/lib/channels/delivery';
import { controls, propose } from '@/lib/agents/actions';
import { usage } from '@/lib/agents/ledger';
import { gateway, offline } from '@/lib/agents/gateway';
import { answer } from '@/lib/agents/run';
import { knowledge, addKnowledge } from '@/lib/agents/knowledge';
import { AppError } from '@/lib/errors';
import { startWork } from '@/lib/staff/work';
import { profile } from './setup';
import { extract, sensitive } from './recorder';

type Thread = Awaited<ReturnType<typeof readThread>>;
function latest(thread: Thread) {
  const m = thread.messages
    .filter((m) => m.direction === 'in' || (m.direction === 'out' && !m.away))
    .at(-1);
  if (!m || m.direction !== 'in' || thread.optedOut || thread.humanOnly) return null;
  const data = z
    .object({ type: z.literal('text'), body: z.string().min(1) })
    .safeParse(m.content).data;
  return data ? { id: m.id, body: data.body } : null;
}
export async function advice(s: TenantScope, thread: Thread) {
  const msg = latest(thread);
  if (!msg) return null;
  const team = await profile(s);
  const policy = await controls(s, 'responder');
  const ran = await s.tx.agentRun.findFirst({ where: { eventKey: 'respond:' + msg.id } });
  const eligible = !policy.stopped && !sensitive(msg.body) && !(await usage(s)).full;
  const matches = eligible && ran?.outcome === 'suggested' ? await knowledge(s, msg.body) : [];
  const source = matches.length === 1 ? matches[0] : null;
  const recorder = await controls(s, 'recorder');
  return {
    id: msg.id,
    source,
    voice: team?.voice,
    question: eligible && !ran && msg.body.length < 10 ? team?.template.reply : null,
    fields: recorder.stopped ? [] : extract(msg.body, msg.id),
    canAsk: !ran && !policy.stopped,
  };
}
export async function assist(
  s: TenantScope,
  conversationId: string,
  id: string,
  mode: 'analyse' | 'record' | 'correct',
  body: string,
) {
  await startWork(s, 'agent.edit');
  const thread = await readThread(s, conversationId);
  const msg = latest(thread);
  if (!msg || msg.id !== id) throw new AppError('crm.conflict');
  if (mode === 'correct') {
    if (sensitive(msg.body)) throw new AppError('access.denied');
    return addKnowledge(s, { title: msg.body, body, source: 'correction:' + id }, true);
  }
  if (mode === 'record') {
    if (!thread.contactId || !extract(msg.body, id).length) throw new AppError('crm.conflict');
    return propose(s, {
      agent: 'recorder',
      eventKey: 'record:' + id,
      source: id,
      reason: thread.name || id,
      payload: {
        tool: 'task',
        contactId: thread.contactId,
        title: body,
        dueAt: new Date((await databaseNow(s.tx)).getTime() + 86400000).toISOString(),
      },
    });
  }
  const policy = await controls(s, 'responder');
  const { region } = await s.tx.business.findUniqueOrThrow({
    where: { id: s.businessId },
    select: { region: true },
  });
  const result =
    sensitive(msg.body) || policy.route.provider !== 'local'
      ? { ok: false as const, reason: 'provider' as const, handover: true as const }
      : await gateway(offline).generate(
          {
            businessRegion: region,
            visitorRegion: region,
            prompt: msg.body,
            stopped: policy.stopped,
            budget: policy.budget,
          },
          [policy.route],
        );
  return answer(s, conversationId, id, result);
}
