import { csvLine } from '@/lib/import/write-csv';
import { requireProof } from '@/lib/accounts/proof';
import { exportPage } from '@/lib/crm/export-customers';
import { writeErrorFile } from '@/lib/import/write-csv';
import { importErrors } from '@/lib/crm/import-service';
import { afterAll, beforeAll, it, expect } from 'vitest';
import type { Client } from 'pg';
import { type TenantScope } from '@/lib/db';
import { createContact, contacts, editContact } from '@/lib/crm/contacts';
import { prepareImport } from '@/lib/crm/prepare-import';
import {
  savePreview,
  importById,
  requestImport,
  importPage,
  undoImport,
  importStopped,
  dropImportLines,
  IMPORT_TOPIC,
} from '@/lib/crm/import-service';
import { EVENTS } from '@/worker/events';
import { connect, newBusinesses, outdateStatistics, testDatabase } from '../support/database';
import { inBusiness, newBranch, newMember } from '../support/members';
const db = testDatabase(3);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
});
afterAll(async () => {
  await db.close();
  await owner.end();
});
const settings = { today: '2026-12-25' as const };
async function setup() {
  const [businessId] = (await newBusinesses(owner, 1)) as [string];
  // Ten thousand customers need a plan without a limit for them.
  await inBusiness(owner, businessId, () =>
    owner.query(
      `insert into "Subscription" ("businessId", "planId", "status")
       select $1, "id", 'active' from "Plan" where "code" = 'professional'`,
      [businessId],
    ),
  );
  const branchId = await newBranch(owner, businessId);
  const boss = await newMember(owner, businessId, { role: 'owner' });
  const manager = await newMember(owner, businessId, { role: 'manager' });
  const seller = await newMember(owner, businessId, { role: 'seller', branches: [branchId] });
  const as = <T>(id: string, fn: (s: TenantScope) => Promise<T>) =>
    db.withTenant({ businessId, actor: { type: 'user', id } }, fn);
  const own = <T>(fn: (s: TenantScope) => Promise<T>) => as(boss, fn);
  const inTenant = <T>(fn: (s: TenantScope) => Promise<T>) =>
    db.withTenant({ businessId, actor: { type: 'system', id: 'worker' } }, fn);
  return { own, as, businessId, boss, manager, seller, branchId, inTenant };
}
const csv = (text: string) => prepareImport({ format: 'csv', bytes: Buffer.from(text) }, settings);
it('previews and applies a 10,000-row import, skips duplicates, retries and restores the initial records', async () => {
  const { businessId, branchId, own, inTenant } = await setup();
  const prior = await own((s) =>
    createContact(s, { name: 'مشتری قبلی', branchId, emails: ['before@example.org'] }),
  );
  const rows = Array.from({ length: 10000 }, (_, i) => 'مشتری ' + i + ',row' + i + '@example.org');
  rows[0] = 'سارا,before@example.org';
  rows[1] = '1234,broken';
  rows[2250] = 'مریم,row2@example.org';
  rows[4000] = 'کیان,wrong';
  const preview = await csv(['نام کامل,ایمیل', ...rows].join('\n'));
  expect(preview.lines.length).toBe(10000);
  expect(preview.lines[1]?.data).toBeNull();
  expect(preview.lines[4000]?.problems).toMatchObject([{ reason: 'email_invalid' }]);
  const { id } = await own((s) => savePreview(s, branchId, 'skip', preview));
  expect(await own((s) => contacts(s))).toHaveLength(1);
  await own((s) => requestImport(s, id, 1, true));
  const event = await own((s) =>
    s.tx.outboxEvent.findFirstOrThrow({ where: { topic: IMPORT_TOPIC, idempotencyKey: id } }),
  );
  expect(event.payload).toEqual({ id });
  const handler = EVENTS.find((e) => e.topic === IMPORT_TOPIC)!;
  const run = () =>
    handler.run(event, { businessId, inTenant, signal: new AbortController().signal });
  await run();
  await run();
  const done = await own((s) => importById(s, id));
  expect(done).toMatchObject({ status: 'done', added: 9997, total: 10000, skipped: 2 });
  expect(await own((s) => s.tx.contact.count({ where: { deletedAt: null } }))).toBe(9998);
  expect(await own((s) => contacts(s, 'row2@example.org'))).toHaveLength(1);
  const failures = await own((s) => importErrors(s, id));
  expect(failures.lines.map((r) => r.row)).toEqual([3, 4002]);
  const chunks: Uint8Array[] = [];
  for await (const chunk of writeErrorFile(failures.headers, failures.lines)) chunks.push(chunk);
  expect(Buffer.concat(chunks).toString()).toContain('email_invalid');
  await outdateStatistics(owner, {
    Contact: ['businessId'],
    ContactImportRow: ['businessId', 'importId', 'contactId'],
  });
  await own((s) => undoImport(s, id, done.version, true));
  expect((await own((s) => contacts(s))).map((r) => r.id)).toEqual([prior.id]);
  await owner.query('analyze "Contact", "ContactImportRow"');
  expect((await own((s) => importById(s, id))).status).toBe('undone');
  await run();
  expect(await own((s) => s.tx.contact.count({ where: { deletedAt: null } }))).toBe(1);
}, 90000);
it('keeps the columns without a field as one note, and an undo still takes everything back', async () => {
  const { own, branchId, inTenant } = await setup();
  const preview = await csv(
    'نام کامل,ایمیل,شرکت,شهر,یادداشت\nمریم,maryam@example.org,نمونه,شیراز,صبح زنگ بزنید',
  );
  const { id } = await own((s) => savePreview(s, branchId, 'keep', preview));
  await own((s) => requestImport(s, id, 1, true));
  await inTenant((s) => importPage(s, id));
  const notes = await own((s) =>
    s.tx.contactActivity.findMany({ where: { action: 'note' }, orderBy: { id: 'asc' } }),
  );
  expect(notes.map((n) => n.note)).toEqual(['صبح زنگ بزنید', 'City: شیراز\nCompany: نمونه']);
  const done = await own((s) => importById(s, id));
  await own((s) => undoImport(s, id, done.version, true));
  expect(await own((s) => contacts(s))).toEqual([]);
});
it('says when the work has stopped, and removes the lines 30 days after the end', async () => {
  const { own, branchId, inTenant, businessId } = await setup();
  const ids: string[] = [];
  for (const name of ['یک', 'دو']) {
    const { id } = await own(async (s) =>
      savePreview(s, branchId, 'keep', await csv(`نام کامل\n${name}`)),
    );
    await own((s) => requestImport(s, id, 1, true));
    ids.push(id);
  }
  const [ended, stuck] = ids as [string, string];
  await inTenant((s) => importPage(s, ended));
  await inBusiness(owner, businessId, () =>
    owner.query(`update "OutboxEvent" set "status" = 'dead' where "idempotencyKey" = $1`, [stuck]),
  );
  expect(await own((s) => importStopped(s, stuck))).toBe(true);
  expect(await own((s) => importStopped(s, ended))).toBe(false);

  const age = (days: number) =>
    inBusiness(owner, businessId, () =>
      owner.query(
        `update "ContactImport" set "updatedAt" = now() - make_interval(days => $1::int)`,
        [days],
      ),
    );
  const lines = (id: string) =>
    own((s) => s.tx.contactImportRow.count({ where: { importId: id } }));
  await age(29);
  expect(await inTenant(dropImportLines)).toBe(0);
  await age(31);
  expect(await inTenant(dropImportLines)).toBe(1);
  expect([await lines(ended), await lines(stuck)]).toEqual([0, 1]); // the stuck one can go on
  const done = await own((s) => importById(s, ended));
  await expect(own((s) => undoImport(s, ended, done.version, true))).rejects.toThrow(
    'crm.conflict',
  );
  expect(await own((s) => contacts(s))).toHaveLength(1);
});
it('protects previews, verifies access again on delivery, and preserves edited records on undo', async () => {
  const { own, as, branchId, manager, seller, inTenant } = await setup();
  const preview = await csv('نام کامل,ایمیل\nمریم,sara@example.org\nنسیم,sara@example.org');
  await expect(as(seller, (s) => savePreview(s, branchId, 'keep', preview))).rejects.toThrow(
    'access.denied',
  );
  const { id } = await own((s) => savePreview(s, branchId, 'keep', preview));
  await expect(as(seller, (s) => importErrors(s, id))).rejects.toThrow('access.denied');
  await expect(as(manager, (s) => importById(s, id))).rejects.toThrow('not_found');
  await expect(own((s) => requestImport(s, id, 1, false))).rejects.toThrow('access.denied');
  await own((s) => requestImport(s, id, 1, true));
  await expect(own((s) => requestImport(s, id, 1, true))).rejects.toThrow('crm.conflict');
  await expect(as(seller, (s) => importPage(s, id))).rejects.toThrow('access.denied');
  await inTenant((s) => importPage(s, id));
  const rows = await own((s) => contacts(s));
  expect(rows).toHaveLength(2);
  const row = rows[0]!;
  await own((s) => editContact(s, { id: row.id, version: 1, name: 'پس از ورود', tags: [] }));
  const done = await own((s) => importById(s, id));
  await expect(own((s) => undoImport(s, id, done.version, true))).rejects.toThrow('crm.conflict');
  expect(await own((s) => contacts(s))).toHaveLength(2);
});
it('requires a fresh proof of the exporting member and protects CSV cells', async () => {
  const { own, as, boss, seller, branchId } = await setup();
  const proof = (userId: string) =>
    requireProof({ sessionId: 's', userId, name: null, businessId: null, provedNow: true });
  await own((s) => createContact(s, { name: '=SUM(1)', branchId, tags: ['+tag'] }));
  await expect(as(seller, (s) => exportPage(s, proof(seller)))).rejects.toThrow('access.denied');
  await expect(own((s) => exportPage(s, proof(seller)))).rejects.toThrow('proof.needed');
  const data = await own((s) => exportPage(s, proof(boss)));
  expect(data.lines).toHaveLength(1);
  expect(csvLine(data.lines[0]!)).toContain("'=SUM(1)");
  expect(csvLine(data.lines[0]!)).toContain("'+tag");
  expect(await own((s) => s.tx.auditLog.count({ where: { action: 'contact.export' } }))).toBe(1);
});

import { archiveContact } from '@/lib/crm/contacts';
import { backup, preview, recover } from '@/lib/pilot/recovery';
it('previews a tenant recovery and restores only archived customers without publishing side effects', async () => {
  const a = await setup(),
    b = await setup();
  const proof = (userId: string) =>
    requireProof({ sessionId: 's', userId, name: null, businessId: null, provedNow: true });
  const p = proof(a.boss);
  const other = await b.own((s) => createContact(s, { branchId: b.branchId, name: 'other' }));
  const before = await b.own((s) => s.tx.contact.findMany());
  const c = await a.own((s) =>
    createContact(s, { branchId: a.branchId, name: 'hidden test customer' }),
  );
  await expect(a.as(a.manager, (s) => backup(s, proof(a.manager)))).rejects.toThrow();
  const { box } = await a.own((s) => backup(s, p));
  expect(box).not.toContain('hidden test customer');
  await expect(b.own((s) => preview(s, proof(b.boss), box))).rejects.toThrow();
  await expect(a.own((s) => preview(s, p, box.slice(0, -8) + 'xxxxxxxx'))).rejects.toThrow();
  await a.own((s) => archiveContact(s, { id: c.id, version: 1 }, true, true));
  const plan = await a.own((s) => preview(s, p, box));
  expect(plan.restore).toHaveLength(1);
  await expect(a.own((s) => recover(s, p, box, 'bad'))).rejects.toThrow();
  const out = await a.own((s) => s.tx.outboxEvent.count());
  const result = await a.own((s) => recover(s, p, box, plan.digest));
  expect(result).toMatchObject({ restored: 1, before: { count: 0 } });
  await expect(a.own((s) => recover(s, p, box, plan.digest))).rejects.toThrow();
  expect(await a.own((s) => s.tx.contact.count({ where: { deletedAt: null } }))).toBe(1);
  expect(await a.own((s) => s.tx.outboxEvent.count())).toBe(out);
  expect(await a.own((s) => s.tx.inboxMessage.count())).toBe(0);
  expect(await a.own((s) => s.tx.agentRequest.count())).toBe(0);
  expect(await b.own((s) => s.tx.contact.findMany())).toEqual(before);
  expect(before[0]?.id).toBe(other.id);
});
