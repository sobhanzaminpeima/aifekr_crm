import { z } from 'zod';
import { writeAudit } from '@/lib/audit';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { startWork } from '@/lib/staff/work';
import { cleanText } from '@/lib/text/normalize';
import { outreachSettings, type OutreachSettings } from './policy';

export const OUTREACH = ['followup', 'sales', 'adviser'] as const;
export type OutreachAgent = (typeof OUTREACH)[number];

export async function settingsOf(s: TenantScope, name: OutreachAgent): Promise<OutreachSettings> {
  const row = await s.tx.agentPolicy.findFirst({ where: { name }, select: { settings: true } });
  return outreachSettings.parse(row?.settings ?? {});
}

const input = outreachSettings.omit({ runnerId: true }).extend({ name: z.enum(OUTREACH) });
/** Only the owner starts an assistant that begins by itself. It only ever suggests. */
export async function setOutreach(s: TenantScope, raw: z.input<typeof input>): Promise<void> {
  const { access } = await startWork(s, 'agent.edit');
  if (access.role !== 'owner') throw new AppError('access.denied');
  const read = input.safeParse(raw);
  if (!read.success) throw new AppError('outreach.content');
  const { name, ...data } = read.data;
  const settings = { ...data, text: cleanText(data.text), runnerId: s.actor.id };
  const { id } = await s.tx.agentPolicy.upsert({
    where: { businessId_name: { businessId: s.businessId, name } },
    // The usual level of these assistants: nothing happens without a yes.
    create: { businessId: s.businessId, name, level: 'approve', settings },
    update: { settings, version: { increment: 1 } },
    select: { id: true },
  });
  await writeAudit(s, {
    action: 'agent.outreach',
    targetType: 'AgentPolicy',
    targetId: id,
    after: { name, on: data.on },
  });
}

/** The scope of whoever switched the assistant on, or null when it is off. */
export async function runnerOf(s: TenantScope, name: OutreachAgent) {
  const settings = await settingsOf(s, name);
  if (!settings.on || !settings.runnerId) return null;
  const scope: TenantScope = { ...s, actor: { type: 'user', id: settings.runnerId } };
  return { settings, scope };
}
