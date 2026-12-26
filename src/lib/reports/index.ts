import { z } from 'zod';
import { checkProof, type Proof } from '@/lib/accounts/proof';
import { writeAudit } from '@/lib/audit';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { startReading, startWork } from '@/lib/staff/work';
import { cleanLine } from '@/lib/text/normalize';
import { checkSpec, runReport } from './run';
import { DATASETS } from './spec';

export * from './question';
export * from './run';
export * from './spec';

const MOST = 100;
const name = z.string().max(400).transform(cleanLine).pipe(z.string().min(1).max(100));

/** Kept for this person, or for everybody here. Each reader sees only the numbers of the own rights. */
export async function saveReport(
  s: TenantScope,
  raw: { name: string; spec: unknown; shared: boolean },
) {
  const spec = checkSpec(raw.spec);
  await startWork(s, DATASETS[spec.dataset].right);
  const read = name.safeParse(raw.name);
  if (!read.success) throw new AppError('report.name');
  if ((await s.tx.savedReport.count({ where: { deletedAt: null } })) >= MOST)
    throw new AppError('report.too_many');
  const { id } = await s.tx.savedReport.create({
    data: {
      businessId: s.businessId,
      ownerId: s.actor.id,
      name: read.data,
      spec,
      shared: raw.shared,
    },
    select: { id: true },
  });
  await writeAudit(s, {
    action: 'report.save',
    targetType: 'SavedReport',
    targetId: id,
    after: { name: read.data, shared: raw.shared },
  });
  return id;
}

export async function savedReports(s: TenantScope) {
  const rows = await s.tx.savedReport.findMany({
    where: { deletedAt: null, OR: [{ ownerId: s.actor.id }, { shared: true }] },
    orderBy: { id: 'desc' },
    take: MOST,
  });
  return rows.map((row) => ({
    ...row,
    spec: checkSpec(row.spec),
    mine: row.ownerId === s.actor.id,
  }));
}

export async function dropReport(s: TenantScope, id: string) {
  const row = z.uuid().safeParse(id).success
    ? await s.tx.savedReport.findFirst({ where: { id, ownerId: s.actor.id, deletedAt: null } })
    : null;
  if (!row) throw new AppError('not_found');
  await startWork(s, DATASETS[checkSpec(row.spec).dataset].right);
  await s.tx.savedReport.update({
    where: { id },
    data: { deletedAt: await databaseNow(s.tx), version: { increment: 1 } },
  });
  await writeAudit(s, {
    action: 'report.delete',
    targetType: 'SavedReport',
    targetId: id,
    before: { name: row.name },
  });
}

/** The same numbers for a file. Taking data out of the program is a right of its own. */
export async function reportForFile(s: TenantScope, raw: unknown, proof: Proof) {
  checkProof(s, proof);
  await startReading(s, 'data.export');
  const report = await runReport(s, raw);
  await writeAudit(s, {
    action: 'report.export',
    targetType: 'Business',
    targetId: s.businessId,
    after: { dataset: report.spec.dataset, measure: report.spec.measure, by: report.spec.by },
  });
  return report;
}
