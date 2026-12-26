import { schedule } from './lead';
import { z } from 'zod';
import { INDUSTRIES } from '@/lib/business/industries';
import { startWork, startReading } from '@/lib/staff/work';
import { createPipeline, title } from '@/lib/crm/sales';
import { defineKind } from '@/lib/crm/custom';
import { writeAudit } from '@/lib/audit';
import type { TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import data from './templates.json' with { type: 'json' };

const persian = z
  .string()
  .trim()
  .min(2)
  .max(180)
  .regex(/[\u0600-\u06ff]/);
const template = z.strictObject({
  version: z.int().positive(),
  pack: z.enum(['shop', 'company', 'booking', 'case', 'project', 'renew']),
  label: persian,
  name: persian,
  open: z.array(persian).length(3),
  won: persian,
  lost: persian,
  fields: z.array(persian).length(2),
  reply: persian,
  question: persian,
  report: persian,
});
const industry = z.enum(INDUSTRIES);
export const templates = z.record(industry, template).parse(data);
export const interview = z.strictObject({
  industry,
  channel: title,
  product: title,
  team: title,
  hour: z.int().min(0).max(23),
  voice: title,
  version: z.int().positive(),
});
const snapshot = interview.extend({
  template,
  pipelineId: z.uuid(),
  kindId: z.uuid(),
  sample: z.boolean(),
});
const name = 'team.setup';
export async function setupView(s: TenantScope) {
  const { access } = await startReading(s, 'agent.edit');
  if (access.role !== 'owner') throw new AppError('access.denied');
  const business = await s.tx.business.findUniqueOrThrow({
    where: { id: s.businessId },
    select: { industry: true },
  });
  const row = await s.tx.agentPolicy.findFirst({ where: { name } });
  const saved = row ? snapshot.parse(row.settings) : null;
  const key = saved?.industry ?? industry.parse(business.industry);
  const stage = saved
    ? await s.tx.pipelineStage.findFirst({
        where: { pipelineId: saved.pipelineId, position: 1, deletedAt: null },
      })
    : null;
  const count = stage
    ? await s.tx.deal.count({ where: { stageId: stage.id, deletedAt: null } })
    : 0;
  return { key, saved, count, preview: saved?.template ?? templates[key] };
}
export async function install(s: TenantScope, raw: z.input<typeof interview>) {
  await startWork(s, 'agent.edit');
  const { key, preview, saved } = await setupView(s);
  const input = interview.parse(raw);
  if (key !== input.industry || preview.version !== input.version)
    throw new AppError('crm.conflict');
  if (saved) return saved;
  const { name: label, open, won, lost, fields } = preview;
  const pipelineId = await createPipeline(s, { name: label, open, won, lost });
  const kind = await defineKind(s, {
    name: label,
    single: false,
    fields: fields.map((label) => ({
      type: 'text',
      label,
      restricted: key === 'clinic' || key === 'legal',
    })),
  });
  const settings = snapshot.parse({
    ...input,
    pipelineId,
    kindId: kind.id,
    template: preview,
    sample: true,
  });
  const row = await s.tx.agentPolicy.create({ data: { businessId: s.businessId, name, settings } });
  await writeAudit(s, {
    action: 'agent.install',
    targetType: 'AgentPolicy',
    targetId: row.id,
    after: { industry: key, version: preview.version },
  });
  await schedule(s, input.hour);
  return settings;
}
export async function clearSample(s: TenantScope) {
  await startWork(s, 'agent.edit');
  const { saved } = await setupView(s);
  if (!saved?.sample) return;
  const row = await s.tx.agentPolicy.update({
    where: { businessId_name: { businessId: s.businessId, name } },
    data: { settings: { ...saved, sample: false }, version: { increment: 1 } },
  });
  await writeAudit(s, {
    action: 'agent.clearSample',
    targetType: 'AgentPolicy',
    targetId: row.id,
    after: { sample: false },
  });
}

export async function profile(s: TenantScope) {
  await startReading(s, 'agent.view');
  const row = await s.tx.agentPolicy.findFirst({ where: { name } });
  if (!row) return null;
  const { voice, template, hour } = snapshot.parse(row.settings);
  return { voice, template, hour };
}
