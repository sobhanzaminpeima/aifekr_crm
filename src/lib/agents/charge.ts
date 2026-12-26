import { balanceOf, giveBack, hasCredit, openMonth, takeUnit } from '@/lib/billing/wallet';
import { writeAudit } from '@/lib/audit';
import type { TenantScope } from '@/lib/db';

/** What costs a credit besides an answered conversation, which the ledger of answers knows. */
export type Unit = {
  agent: 'sales' | 'followup' | 'finance';
  kind: 'lead' | 'sent' | 'collected';
  issue: string;
};

/**
 * One unit for one piece of work, however often it is asked for. False: no credit is left. Whoever
 * calls it before the work then stops; after the work it is a present.
 */
export async function charge(s: TenantScope, { agent, kind, issue }: Unit): Promise<boolean> {
  const { tx, businessId } = s;
  const eventKey = `${kind}:${issue}`;
  if (await tx.agentCredit.count({ where: { eventKey } })) return true;
  await openMonth(s);
  if (!hasCredit(await balanceOf(s))) return false;
  const { id } = await tx.agentCredit.create({
    data: { businessId, agent, kind, issue, eventKey, units: 1 },
    select: { id: true },
  });
  await takeUnit(s, id);
  await writeAudit(s, {
    action: 'agent.credit',
    targetType: 'AgentCredit',
    targetId: id,
    after: { kind, units: 1 },
  });
  return true;
}

/** The work did not arrive, so it costs nothing. */
export async function refund(s: TenantScope, { agent, kind, issue }: Unit): Promise<void> {
  const { tx, businessId } = s;
  const paid = await tx.agentCredit.findFirst({ where: { eventKey: `${kind}:${issue}` } });
  const eventKey = `back:${kind}:${issue}`;
  if (!paid || (await tx.agentCredit.count({ where: { eventKey } }))) return;
  const { id } = await tx.agentCredit.create({
    data: { businessId, agent, kind: 'back', issue, eventKey, units: -1 },
    select: { id: true },
  });
  await giveBack(s, paid.id);
  await writeAudit(s, {
    action: 'agent.credit',
    targetType: 'AgentCredit',
    targetId: id,
    after: { kind: 'back', units: -1 },
  });
}
