import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { authorize } from '@/lib/access';
import type { Proof } from '@/lib/accounts/proof';
import { hashToken } from '@/lib/accounts/token';
import { raiseAlert } from '@/lib/alerts';
import { writeAudit } from '@/lib/audit';
import { decrypt, encrypt } from '@/lib/crypto';
import { databaseNow, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import type { Transactions } from '@/lib/files/customer';
import type { Store } from '@/lib/files/storage';
import { searchText } from '@/lib/text/normalize';
import { makeCopy, readCopy } from './archive';
import { requireOwner } from './owners';

// A restore brings back customers that are archived or gone. It writes only into the tables of the
// customers: no message, no payment, no work of an agent and no event for the worker comes from it.

const purpose = 'pilot.customers.v1';
/** What the browser may send back. A larger list has the automatic copies instead. */
export const MAX_BOX = 512 * 1024;
const PART = 500;

const day = z.coerce.date();
const identity = z.object({
  channel: z.string(),
  value: z.string(),
  deletedAt: day.nullable(),
});
const person = z.object({
  id: z.uuid(),
  version: z.int().positive(),
  branchId: z.uuid(),
  ownerId: z.uuid(),
  companyId: z.uuid().nullable(),
  mergedIntoId: z.uuid().nullable(),
  kind: z.enum(['person', 'company']),
  name: z.string(),
  source: z.string(),
  tags: z.array(z.string()),
  createdAt: day,
  deletedAt: day.nullable(),
  identities: z.array(identity),
});
type Person = z.output<typeof person>;
const snapshot = z.object({
  businessId: z.uuid(),
  id: z.uuid(),
  expires: z.int(),
  contacts: z.array(person).max(100000),
});
type Customers = { copyId: string; people: Person[] };

async function capture(s: TenantScope) {
  const id = randomUUID();
  const now = await databaseNow(s.tx);
  const contacts = await s.tx.contact.findMany({
    where: { deletedAt: null, mergedIntoId: null },
    orderBy: { id: 'asc' },
    take: 100001,
    include: { identities: { where: { deletedAt: null } } },
  });
  if (contacts.length > 100000) throw new AppError('copy.too_large');
  const expires = now.getTime() + 7 * 86400000;
  const box = await encrypt(
    s,
    purpose,
    JSON.stringify({ id, businessId: s.businessId, expires, contacts }),
  );
  // Never hand out a file that nobody can bring back.
  if (box.length > MAX_BOX) throw new AppError('copy.too_large');
  await writeAudit(s, {
    action: 'contact.backup',
    targetType: 'Contact',
    targetId: id,
    after: { count: contacts.length },
  });
  return { box, id, count: contacts.length, expires };
}
export async function backup(s: TenantScope, proof: Proof) {
  await requireOwner(s, proof);
  const result = await capture(s);
  await raiseAlert(s, s.actor.id, 'backup_created', {});
  return result;
}

async function planOf(s: TenantScope, { copyId, people }: Customers) {
  const { tx } = s;
  const live = await tx.contact.findMany({
    select: { id: true, deletedAt: true, version: true, mergedIntoId: true },
  });
  const byId = new Map(live.map((r) => [r.id, r]));
  const branches = new Set((await tx.branch.findMany({ select: { id: true } })).map((r) => r.id));
  const members = new Set(
    (await tx.membership.findMany({ select: { userId: true } })).map((r) => r.userId),
  );
  /** Archived since the copy: comes back as it is now, also with changes made in between. */
  const restore: { id: string; version: number }[] = [];
  /** Not in the database any more: comes back as it is in the copy. */
  const add: Person[] = [];
  let skipped = 0,
    unchanged = 0,
    changed = 0;
  for (const c of people) {
    if (c.deletedAt || c.mergedIntoId) continue;
    const row = byId.get(c.id);
    if (!row) {
      if (branches.has(c.branchId) && members.has(c.ownerId)) add.push(c);
      else skipped++;
    } else if (row.mergedIntoId) skipped++;
    else if (row.deletedAt) restore.push({ id: c.id, version: row.version });
    else if (row.version === c.version) unchanged++;
    else changed++;
  }
  const digest = hashToken(
    JSON.stringify([
      s.businessId,
      s.actor.id,
      copyId,
      restore,
      add.map((c) => c.id),
      skipped,
      unchanged,
      changed,
    ]),
  );
  return { restore, add, skipped, unchanged, changed, digest };
}

async function apply(s: TenantScope, copy: Customers, approval: string) {
  const plan = await planOf(s, copy);
  if (plan.digest !== approval || !(plan.restore.length + plan.add.length))
    throw new AppError('crm.conflict');
  const { tx, businessId, actor } = s;
  const ids = plan.restore.map((r) => r.id);
  const versions = new Set(plan.restore.map((r) => r.version));
  let count = 0;
  // Page by page, with the ids themselves: a join with a list can compare every row with every other
  // one while the database does not know yet how many customers this business has.
  for (const version of versions) {
    const same = plan.restore.filter((r) => r.version === version).map((r) => r.id);
    for (let at = 0; at < same.length; at += PART) {
      const page = same.slice(at, at + PART);
      count += await tx.$executeRaw`
        update "Contact" set "deletedAt" = null, "version" = "version" + 1,
          "updatedAt" = clock_timestamp()
        where "businessId" = ${businessId}::uuid and "id" = any(${page}::uuid[])
          and "version" = ${version} and "deletedAt" is not null and "mergedIntoId" is null`;
    }
  }
  if (count !== ids.length) throw new AppError('crm.conflict');
  const back = new Set(plan.add.map((c) => c.id));
  const there = new Set((await tx.contact.findMany({ select: { id: true } })).map((r) => r.id));
  // Companies first: a person points to one.
  const ordered = [...plan.add].sort((a, b) => Number(!!a.companyId) - Number(!!b.companyId));
  for (let at = 0; at < ordered.length; at += PART) {
    const part = ordered.slice(at, at + PART);
    await tx.contact.createMany({
      data: part.map(({ version, companyId, ...c }) => ({
        id: c.id,
        branchId: c.branchId,
        ownerId: c.ownerId,
        kind: c.kind,
        name: c.name,
        source: c.source,
        tags: c.tags,
        createdAt: c.createdAt,
        businessId,
        searchName: searchText(c.name),
        version: version + 1,
        companyId: companyId && (there.has(companyId) || back.has(companyId)) ? companyId : null,
      })),
    });
    await tx.contactIdentity.createMany({
      data: part.flatMap((c) =>
        c.identities
          .filter((i) => !i.deletedAt)
          .map(({ channel, value }) => ({ businessId, contactId: c.id, channel, value })),
      ),
      skipDuplicates: true,
    });
  }
  const all = [...ids, ...back];
  for (let at = 0; at < all.length; at += PART) {
    const part = all.slice(at, at + PART);
    await tx.contactActivity.createMany({
      data: part.map((contactId) => ({
        businessId,
        contactId,
        actorId: actor.id,
        action: 'restore',
      })),
    });
  }
  await writeAudit(s, {
    action: 'contact.recover',
    targetType: 'Business',
    targetId: businessId,
    after: { restored: ids.length, added: back.size, copy: copy.copyId },
  });
  return all.length;
}

/** From a file that an owner has kept. */
async function fromBox(s: TenantScope, box: string): Promise<Customers> {
  const copy = snapshot.parse(JSON.parse(await decrypt(s, purpose, box)));
  if (copy.businessId !== s.businessId || copy.expires <= (await databaseNow(s.tx)).getTime())
    throw new AppError('access.denied');
  return { copyId: copy.id, people: copy.contacts };
}
export async function preview(s: TenantScope, proof: Proof, box: string) {
  await requireOwner(s, proof);
  await authorize(s, 'customer.delete');
  return planOf(s, await fromBox(s, box));
}
export async function recover(s: TenantScope, proof: Proof, box: string, approval: string) {
  await requireOwner(s, proof);
  await authorize(s, 'customer.delete');
  const copy = await fromBox(s, box);
  const before = await capture(s);
  return { before, restored: await apply(s, copy, approval) };
}

/** From a copy in the private storage of this business. */
async function fromStore(run: Transactions, store: Store, id: string): Promise<Customers> {
  const tables = await readCopy(run, store, id, ['contact', 'contactIdentity']);
  const own = new Map<string, unknown[]>();
  for (const row of tables.contactIdentity ?? []) {
    const list = own.get(String(row.contactId)) ?? [];
    list.push(row);
    own.set(String(row.contactId), list);
  }
  const people = (tables.contact ?? []).map((row) =>
    person.parse({ ...row, identities: own.get(String(row.id)) ?? [] }),
  );
  return { copyId: id, people };
}
async function mayRestore(run: Transactions, proof: Proof) {
  await run(async (s) => {
    await requireOwner(s, proof);
    await authorize(s, 'customer.delete');
  });
}
export async function previewCopy(run: Transactions, store: Store, proof: Proof, id: string) {
  await mayRestore(run, proof);
  const copy = await fromStore(run, store, id);
  return run((s) => planOf(s, copy));
}
/** A copy of everything as it is now is made first. Without it nothing is restored. */
export async function recoverCopy(
  run: Transactions,
  store: Store,
  proof: Proof,
  id: string,
  approval: string,
) {
  await mayRestore(run, proof);
  const copy = await fromStore(run, store, id);
  const before = await makeCopy(run, store, 'before_restore');
  // All of them or nobody, also when it takes longer than other work may.
  const restored = await run(
    async (s) => {
      await requireOwner(s, proof);
      await authorize(s, 'customer.delete');
      return apply(s, copy, approval);
    },
    { isLong: true },
  );
  return { before: before.id, restored };
}
