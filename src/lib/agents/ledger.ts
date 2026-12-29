import { z } from 'zod';
import { databaseNow, type TenantScope } from '@/lib/db';
import { writeAudit } from '@/lib/audit';
import { raiseAlert } from '@/lib/alerts';
import { startWork, startReading } from '@/lib/staff/work';
import { dayIn, periodRange } from '@/lib/time';
import { balanceOf, giveBack, hasCredit, openMonth, takeUnit } from '@/lib/billing/wallet';
import { AppError } from '@/lib/errors';
import { controls } from './actions';

const event = z.strictObject({
  eventKey: z.string().min(1).max(150),
  issue: z.uuid(),
  kind: z.enum(['answered', 'confirmed', 'silent', 'handed', 'reopened']),
});
export type Outcome = z.output<typeof event>;
type Prior = { kind: string; units: number; createdAt: Date };
const hour = 3600000;
export function unitsFor(previous: Prior | null, kind: Outcome['kind'], now: Date) {
  const age = previous ? now.getTime() - previous.createdAt.getTime() : 0;
  if (kind === 'handed' || kind === 'reopened')
    return previous?.units === 1 && (kind === 'handed' || age <= 72 * hour) ? -1 : 0;
  if (previous?.kind !== 'answered') return 0;
  return kind === 'confirmed' || (kind === 'silent' && age >= 24 * hour) ? 1 : 0;
}
export async function usage(s: TenantScope) {
  await startReading(s, 'agent.view');
  const now = await databaseNow(s.tx);
  const { region } = await s.tx.business.findUniqueOrThrow({
    where: { id: s.businessId },
    select: { region: true },
  });
  const zone = region === 'iran' ? 'Asia/Tehran' : 'UTC';
  const { from, until } = periodRange(dayIn(now, zone), 'month', {
    zone,
    calendar: region === 'iran' ? 'jalali' : 'gregorian',
  });
  const rows = await s.tx.agentCredit.aggregate({
    where: { createdAt: { gte: from, lt: until } },
    _sum: { units: true },
  });
  const used = Math.max(0, rows._sum.units ?? 0);
  const { cap } = await controls(s, 'responder');
  await openMonth(s);
  const credit = await balanceOf(s);
  return {
    used,
    cap,
    credit,
    warning: used * 5 >= cap * 4,
    // Without a credit the assistants stop and people answer, as at the cap of the owner.
    full: used >= cap || !hasCredit(credit),
  };
}
export async function recordOutcome(s: TenantScope, raw: Outcome) {
  await startWork(s, 'agent.edit');
  const { tx, businessId } = s;
  const input = event.parse(raw);
  const existing = await tx.agentCredit.findFirst({ where: { eventKey: input.eventKey } });
  if (existing) {
    if (existing.issue !== input.issue || existing.kind !== input.kind)
      throw new AppError('crm.conflict');
    return existing;
  }
  const previous = await tx.agentCredit.findFirst({
    where: { issue: input.issue },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  // The clock of a server can jump back a little. The next event is still later than the one before.
  const clock = await databaseNow(tx);
  const after = previous ? previous.createdAt.getTime() + 1 : 0;
  const now = new Date(Math.max(clock.getTime(), after));
  const units = unitsFor(previous, input.kind, now);
  if ((input.kind === 'confirmed' || input.kind === 'silent') && !units)
    throw new AppError('agent.unresolved');
  if (input.kind === 'answered' && previous && previous.kind !== 'reopened')
    throw new AppError('crm.conflict');
  if (input.kind === 'reopened' && previous?.kind === 'reopened')
    throw new AppError('crm.conflict');
  const balance = await usage(s);
  if (units > 0 && balance.full) throw new AppError('agent.limit');
  const row = await tx.agentCredit.create({
    data: { businessId, agent: 'responder', ...input, units, createdAt: now },
  });
  if (units > 0) await takeUnit(s, row.id);
  if (units < 0) {
    const charged = await tx.agentCredit.findFirst({
      where: { issue: input.issue, units: { gt: 0 } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    if (charged) await giveBack(s, charged.id);
  }
  if (
    units > 0 &&
    ((!balance.warning && (balance.used + units) * 5 >= balance.cap * 4) ||
      balance.used + units === balance.cap)
  ) {
    const owners = await tx.membership.findMany({
      where: { status: 'active', role: 'owner' },
      select: { userId: true },
    });
    for (const owner of owners) await raiseAlert(s, owner.userId, 'credit_warning', {});
  }
  await writeAudit(s, {
    action: 'agent.credit',
    targetType: 'AgentCredit',
    targetId: row.id,
    after: { kind: input.kind, units },
  });
  return row;
}
