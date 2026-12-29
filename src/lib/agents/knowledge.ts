import { z } from 'zod';
import { startReading, startWork } from '@/lib/staff/work';
import { writeAudit } from '@/lib/audit';
import type { TenantScope } from '@/lib/db';
import { cleanText, searchText } from '@/lib/text/normalize';
import { title } from '@/lib/crm/sales';
import { AppError } from '@/lib/errors';

const article = z.strictObject({
  title,
  body: z.string().max(20000).transform(cleanText).pipe(z.string().min(1)),
  source: z.string().max(500).min(1),
});
export async function addKnowledge(s: TenantScope, raw: z.input<typeof article>, review = false) {
  await startWork(s, 'knowledge.edit');
  const data = article.parse(raw);
  const row = await s.tx.knowledgeEntry.create({
    data: {
      ...data,
      search: searchText(data.title),
      state: review ? 'review' : 'ready',
      businessId: s.businessId,
    },
  });
  await writeAudit(s, {
    action: 'agent.knowledge',
    targetType: 'KnowledgeEntry',
    targetId: row.id,
    after: { state: row.state, version: 1 },
  });
  return row;
}
export async function knowledge(s: TenantScope, term = '') {
  await startReading(s, 'agent.view');
  const query = searchText(term.slice(0, 300));
  const rows = await s.tx.knowledgeEntry.findMany({
    where: { deletedAt: null, state: 'ready', ...(term ? { search: query } : {}) },
    take: 50,
    orderBy: { id: 'desc' },
    select: { id: true, source: true, title: true, body: true, version: true, state: true },
  });
  const correction = term && rows.find((r) => r.source.startsWith('correction:'));
  return correction ? [correction] : rows;
}
export async function removeKnowledge(s: TenantScope, id: string, version: number) {
  await startWork(s, 'knowledge.edit');
  const { count } = await s.tx.knowledgeEntry.updateMany({
    where: { id: z.uuid().parse(id), version, deletedAt: null },
    data: { deletedAt: new Date(), version: { increment: 1 } },
  });
  if (!count) throw new AppError('crm.conflict');
  await writeAudit(s, {
    action: 'agent.remove',
    targetType: 'KnowledgeEntry',
    targetId: id,
    before: { version },
    after: { removed: true },
  });
}

export async function publishKnowledge(s: TenantScope, id: string, version: number) {
  await startWork(s, 'knowledge.edit');
  const { count } = await s.tx.knowledgeEntry.updateMany({
    where: { id: z.uuid().parse(id), version, state: 'review', deletedAt: null },
    data: { state: 'ready', version: { increment: 1 } },
  });
  if (!count) throw new AppError('crm.conflict');
  await writeAudit(s, {
    action: 'agent.publish',
    targetType: 'KnowledgeEntry',
    targetId: id,
    before: { version },
    after: { state: 'ready' },
  });
}
