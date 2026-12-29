import { checkProof, type Proof } from '@/lib/accounts/proof';
import { authorize } from '@/lib/access';
import { limitTo } from '@/lib/access/records';
import { writeAudit } from '@/lib/audit';
import { type TenantScope } from '@/lib/db';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { startWork } from '@/lib/staff/work';

export async function exportPage(scope: TenantScope, proof: Proof, before?: string) {
  checkProof(scope, proof);
  if (before) await authorize(scope, 'data.export');
  else await startWork(scope, 'data.export');
  const grant = await authorize(scope, 'customer.view');
  await authorize(scope, 'customer.contact_details');
  const where = { ...limitTo(grant), deletedAt: null };
  const identities = {
    where: { deletedAt: null },
    orderBy: { id: 'asc' as const },
    select: { channel: true, value: true },
  };
  const rows = await scope.tx.contact.findMany({
    where: {
      ...where,
      mergedIntoId: null,
      ...(before ? { id: { lt: z.uuid().parse(before) } } : {}),
    },
    orderBy: { id: 'desc' },
    take: 500,
    select: {
      id: true,
      name: true,
      tags: true,
      identities,
      mergedContacts: { where, select: { identities } },
    },
  });
  if (!before)
    await writeAudit(scope, {
      action: 'contact.export',
      targetType: 'CustomerExport',
      targetId: randomUUID(),
      after: { format: 'csv' },
    });
  return {
    next: rows.length === 500 ? rows.at(-1)!.id : undefined,
    lines: rows.map((row) => {
      const all = [...row.identities, ...row.mergedContacts.flatMap((c) => c.identities)];
      const values = (channel: string) =>
        [...new Set(all.filter((i) => i.channel === channel).map((i) => i.value))].join(', ');
      return [row.name, values('phone'), values('email'), row.tags.join(', ')];
    }),
  };
}
