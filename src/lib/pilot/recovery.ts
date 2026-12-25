import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { databaseNow, type TenantScope } from '@/lib/db';
import { checkProof, type Proof } from '@/lib/accounts/proof';
import { hashToken } from '@/lib/accounts/token';
import { startWork } from '@/lib/staff/work';
import { authorize } from '@/lib/access';
import { AppError } from '@/lib/errors';
import { encrypt, decrypt } from '@/lib/crypto';
import { archiveContact } from '@/lib/crm/contacts';
import { writeAudit } from '@/lib/audit';
import { raiseAlert } from '@/lib/alerts';

const purpose = 'pilot.customers.v1';
const snapshot = z.object({
  businessId: z.uuid(),
  id: z.uuid(),
  expires: z.int(),
  contacts: z.array(z.object({ id: z.uuid(), version: z.int().positive() })).max(100000),
});
async function owner(s: TenantScope, proof: Proof) {
  checkProof(s, proof);
  const { access } = await startWork(s, 'data.export');
  if (access.role !== 'owner') throw new AppError('access.denied');
  await authorize(s, 'customer.view');
  await authorize(s, 'customer.contact_details');
}
async function capture(s: TenantScope) {
  const id = randomUUID();
  const now = await databaseNow(s.tx);
  const contacts = await s.tx.contact.findMany({
    where: { deletedAt: null, mergedIntoId: null },
    orderBy: { id: 'asc' },
    take: 100001,
    include: { identities: { where: { deletedAt: null } } },
  });
  if (contacts.length > 100000) throw new AppError('crm.conflict');
  const expires = now.getTime() + 7 * 86400000;
  const box = await encrypt(
    s,
    purpose,
    JSON.stringify({ id, businessId: s.businessId, expires, contacts }),
  );
  await writeAudit(s, {
    action: 'contact.backup',
    targetType: 'Contact',
    targetId: id,
    after: { count: contacts.length },
  });
  return { box, id, count: contacts.length, expires };
}
export async function backup(s: TenantScope, proof: Proof) {
  await owner(s, proof);
  const result = await capture(s);
  await raiseAlert(s, s.actor.id, 'backup_created', {});
  return result;
}
export async function preview(s: TenantScope, proof: Proof, box: string) {
  await owner(s, proof);
  await authorize(s, 'customer.delete');
  const copy = snapshot.parse(JSON.parse(await decrypt(s, purpose, box)));
  if (copy.businessId !== s.businessId || copy.expires <= (await databaseNow(s.tx)).getTime())
    throw new AppError('access.denied');
  const live = await s.tx.contact.findMany({
    select: { id: true, deletedAt: true, version: true, mergedIntoId: true },
  });
  const byId = new Map(live.map((r) => [r.id, r]));
  const restore = [];
  let skipped = 0,
    unchanged = 0;
  for (const c of copy.contacts) {
    const row = byId.get(c.id);
    if (row && !row.deletedAt && row.version === c.version) unchanged++;
    else if (row?.deletedAt && !row.mergedIntoId && row.version === c.version + 1)
      restore.push({ id: c.id, version: row.version });
    else skipped++;
  }
  const digest = hashToken(
    JSON.stringify([s.businessId, s.actor.id, copy.id, restore, skipped, unchanged]),
  );
  return { restore, skipped, unchanged, digest };
}
export async function recover(s: TenantScope, proof: Proof, box: string, approval: string) {
  const plan = await preview(s, proof, box);
  if (plan.digest !== approval || !plan.restore.length) throw new AppError('crm.conflict');
  const before = await capture(s);
  for (const row of plan.restore) await archiveContact(s, row, false, true);
  return { before, restored: plan.restore.length };
}
