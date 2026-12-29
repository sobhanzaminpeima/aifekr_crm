import { z } from 'zod';
import { databaseNow, type TenantScope } from '@/lib/db';
import { hashToken } from '@/lib/accounts/token';
import { statusQuestion } from '@/lib/shop/inquiry';
import { readThread, reply } from '@/lib/channels/delivery';
import { controls, propose } from '@/lib/agents/actions';
import { usage } from '@/lib/agents/ledger';
import { gateway, offline } from '@/lib/agents/gateway';
import { answer, replySource } from '@/lib/agents/run';
import { addKnowledge } from '@/lib/agents/knowledge';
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
  const inquiry = !!statusQuestion(msg.body);
  const context = { conversationId: thread.id, messageId: msg.id };
  const source =
    eligible &&
    ran?.outcome === 'suggested' &&
    ran.steps.includes(inquiry ? 'order_status' : 'knowledge')
      ? await replySource(s, context, msg.body)
      : undefined;
  const recorder = await controls(s, 'recorder');
  return {
    id: msg.id,
    source,
    inquiry,
    confirmation:
      inquiry && source ? hashToken(JSON.stringify([thread.id, msg.id, source.body])) : null,
    voice: team?.voice,
    question: eligible && !inquiry && !ran && msg.body.length < 10 ? team?.template.reply : null,
    fields: recorder.stopped ? [] : extract(msg.body, msg.id),
    canAsk: !ran && !policy.stopped,
  };
}
/** A person confirms the exact suggestion. Recheck the latest message, rights, proof,
 * policy and status under the same business lock used to append a reply. */
export async function sendOrderStatus(
  s: TenantScope,
  conversationId: string,
  messageId: string,
  confirmation: string,
) {
  await startWork(s, 'agent.edit');
  const tip = await advice(s, await readThread(s, conversationId));
  if (
    !tip?.source ||
    !tip.confirmation ||
    tip.id !== messageId ||
    tip.confirmation !== confirmation
  )
    throw new AppError('crm.conflict');
  return reply(s, { conversationId, nonce: messageId, body: tip.source.body });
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
    if (sensitive(msg.body) || statusQuestion(msg.body)) throw new AppError('access.denied');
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
