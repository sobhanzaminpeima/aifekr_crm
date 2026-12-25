import { z } from 'zod';
import { startWork } from '@/lib/staff/work';
import { writeAudit } from '@/lib/audit';
import { raiseAlert } from '@/lib/alerts';
import type { TenantScope } from '@/lib/db';
import { onlyAllowed } from '@/lib/access/records';
import { authorize } from '@/lib/access';
import { AppError } from '@/lib/errors';
import { controls } from './actions';
import { usage } from './ledger';
import { knowledge } from './knowledge';
import type { Result } from './gateway';

export async function answer(
  s: TenantScope,
  conversationId: string,
  messageId: string,
  result: Result,
) {
  await startWork(s, 'agent.edit');
  const { tx, businessId } = s;
  const thread = onlyAllowed(
    await authorize(s, 'conversation.view'),
    await tx.conversation.findFirst({
      where: { id: z.uuid().parse(conversationId), deletedAt: null },
    }),
  );
  const eventKey = 'respond:' + z.uuid().parse(messageId);
  const message = await tx.inboxMessage.findFirst({
    where: { conversationId, direction: 'in', deletedAt: null },
    orderBy: { position: 'desc' },
  });
  if (!message || message.id !== messageId || (await tx.agentRun.count({ where: { eventKey } })))
    throw new AppError('crm.conflict');
  const query = z
    .object({ type: z.literal('text'), body: z.string().trim().min(1).max(300) })
    .safeParse(message.content).data;
  const policy = await controls(s, 'responder');
  const balance = await usage(s);
  const can =
    !!query &&
    !thread.optedOut &&
    !thread.humanOnly &&
    !policy.stopped &&
    !balance.full &&
    result.ok;
  // Only approved content matching the whole question is returned. Model output never chooses a customer or executable tool.
  const matches = can ? await knowledge(s, query.body) : [];
  const source = matches.length === 1 ? matches[0] : undefined;
  const outcome = source
    ? 'suggested'
    : policy.stopped
      ? 'stopped'
      : balance.full
        ? 'limit'
        : !result.ok
          ? result.reason
          : 'human';
  if (!source) {
    await tx.conversation.update({
      where: { id: conversationId },
      data: { humanOnly: true, version: { increment: 1 } },
    });
    await raiseAlert(s, thread.ownerId, 'agent_handover', {});
  }
  const run = await tx.agentRun.create({
    data: {
      businessId,
      userId: s.actor.id,
      agent: 'responder',
      eventKey,
      model: result.ok ? result.model : 'none',
      outcome,
      steps: source ? ['scope', 'knowledge', 'suggest'] : ['scope', 'handover'],
      tokens: result.ok ? result.tokens : 0,
      cost: result.ok ? BigInt(result.cost) : 0n,
      elapsed: result.ok ? result.elapsed : 0,
    },
  });
  await writeAudit(s, {
    action: 'agent.run',
    targetType: 'AgentRun',
    targetId: run.id,
    after: { outcome },
  });
  return { run, source };
}
