import { addNote, timeline } from '@/lib/crm/history';
import { previewMerge, mergePair } from '@/lib/crm/merge';
import { countRecords, giveRecords } from '@/lib/staff/transfer';
import type { Client } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  archiveContact,
  contactById,
  contacts,
  createContact,
  editContact,
} from '@/lib/crm/contacts';
import type { TenantScope } from '@/lib/db';
import { connect, newBusinesses, testDatabase } from '../support/database';
import { newBranch, newMember } from '../support/members';

const db = testDatabase(4);
let owner: Client;
beforeAll(async () => {
  owner = await connect('owner');
});
afterAll(async () => {
  await db.close();
  await owner.end();
});

async function shop() {
  const [businessId] = (await newBusinesses(owner, 1)) as [string];
  const branchId = await newBranch(owner, businessId);
  const boss = await newMember(owner, businessId, { role: 'owner' });
  const as = <T>(id: string, fn: (s: TenantScope) => Promise<T>) =>
    db.withTenant({ businessId, actor: { type: 'user', id } }, fn);
  const add = (name: string) => as(boss, (s) => createContact(s, { name, branchId }));
  return { as, businessId, branchId, boss, add };
}
it('matches keyboard variants and phone formats without exposing hidden contact details', async () => {
  const { as, boss, businessId, branchId } = await shop();
  const row = await as(boss, (s) =>
    createContact(s, {
      branchId,
      name: 'علي‌رضا كريمي',
      phones: ['۰۹۱۲۱۲۳۴۵۶۷', '+989121234567'],
      emails: ['EXAMPLE@example.org'],
      tags: ['نمونه', 'نمونه'],
    }),
  );
  expect(row.tags).toEqual(['نمونه']);
  const read = await as(boss, (s) => contactById(s, row.id));
  expect(read.identities).toHaveLength(2);
  for (const word of ['علیرضا کریمی', '٠٩١٢١٢٣٤٥٦٧', 'example@example.org']) {
    expect(await as(boss, (s) => contacts(s, word))).toEqual([row]);
  }
  const restricted = await newMember(owner, businessId, {
    role: 'custom',
    customActions: ['customer.view'],
  });
  expect(await as(restricted, (s) => contactById(s, row.id))).not.toHaveProperty('identities');
  expect(await as(restricted, (s) => contacts(s, '9121234567'))).toEqual([]);
  expect(await as(boss, (s) => contacts(s, '%'))).toEqual([]);
});
it('keeps records inside both the branch and assignment, even with an exact id', async () => {
  const { as, boss, businessId, branchId, add } = await shop();
  const other = await newBranch(owner, businessId);
  const seller = await newMember(owner, businessId, { role: 'seller', branches: [branchId] });
  const hidden = await add('خاص');
  const own = await as(seller, (s) => createContact(s, { branchId, name: 'خریدار' }));
  expect(await as(seller, (s) => contacts(s))).toEqual([own]);
  await expect(as(seller, (s) => contactById(s, hidden.id))).rejects.toThrow('not_found');
  await expect(
    as(seller, (s) => createContact(s, { branchId: other, name: 'خریدار' })),
  ).rejects.toThrow('not_found');
  await expect(
    as(seller, (s) => createContact(s, { branchId, ownerId: boss, name: 'خریدار' })),
  ).rejects.toThrow('not_found');
  const second = await shop();
  await expect(second.as(second.boss, (s) => contactById(s, own.id))).rejects.toThrow('not_found');
});
it('allows only visible companies and preserves an existing contact on concurrent edits', async () => {
  const { as, boss, branchId, add } = await shop();
  const company = await as(boss, (s) =>
    createContact(s, { kind: 'company', name: 'بهار', branchId }),
  );
  const { id, version } = await as(boss, (s) =>
    createContact(s, { name: 'سارا', branchId, companyId: company.id }),
  );
  await expect(
    as(boss, (s) => createContact(s, { name: 'رضا', branchId, companyId: id })),
  ).rejects.toThrow('not_found');
  const results = await Promise.allSettled(
    ['الف', 'ب'].map((name) => as(boss, (s) => editContact(s, { id, version, name }))),
  );
  expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
  expect(results.find((x) => x.status === 'rejected')?.reason).toMatchObject({
    code: 'contact.conflict',
  });
  expect((await as(boss, (s) => contactById(s, id))).version).toBe(2);
  expect((await add('دیگر')).version).toBe(1);
});
it('requires confirmation and restores the very same archived row with a new version', async () => {
  const { as, boss, add } = await shop();
  const { id, version } = await add('برگشت');
  await expect(as(boss, (s) => archiveContact(s, { id, version }, true, false))).rejects.toThrow(
    'contact.confirm',
  );
  const next = await as(boss, (s) => archiveContact(s, { id, version }, true, true));
  expect(await as(boss, (s) => contacts(s))).toEqual([]);
  await as(boss, (s) => archiveContact(s, { id, version: next }, false, true));
  expect(await as(boss, (s) => contacts(s))).toMatchObject([{ id, version: 3 }]);
});
it('transfers active and archived contacts together only to a colleague with the right branches', async () => {
  const { as, businessId, branchId, boss } = await shop();
  const other = await newBranch(owner, businessId);
  const seller = await newMember(owner, businessId, { role: 'seller', branches: [branchId] });
  const wrong = await newMember(owner, businessId, { role: 'seller', branches: [other] });
  const first = await as(seller, (s) => createContact(s, { name: 'اول', branchId }));
  const second = await as(seller, (s) => createContact(s, { name: 'دوم', branchId }));
  await as(boss, (s) => archiveContact(s, { id: second.id, version: 1 }, true, true));
  await expect(as(boss, (s) => giveRecords(s, { from: seller, to: wrong }))).rejects.toThrow(
    'staff.wrong_receiver',
  );
  expect(await as(boss, (s) => countRecords(s, seller))).toMatchObject({ contacts: 2 });
  expect(await as(boss, (s) => giveRecords(s, { from: seller, to: boss }))).toMatchObject({
    contacts: 2,
  });
  expect(await as(seller, (s) => contacts(s))).toEqual([]);
  expect(await as(boss, (s) => contactById(s, first.id))).toMatchObject({
    version: 2,
    ownerId: boss,
  });
});

it('previews shared normalized addresses, keeps the full history and reverses the merge', async () => {
  const { boss, branchId, as } = await shop();
  const first = await as(boss, (s) =>
    createContact(s, { branchId, name: 'علی', phones: ['۰۹۱۲۱۲۳۴۵۶۷'] }),
  );
  const other = await as(boss, (s) =>
    createContact(s, {
      branchId,
      name: 'علی احمدی',
      phones: ['+989121234567'],
      emails: ['Ali@example.com'],
    }),
  );
  await as(boss, (s) => addNote(s, first.id, 'یک'));
  await as(boss, (s) => addNote(s, other.id, 'دو'));
  const preview = await as(boss, (s) => previewMerge(s, first.id));
  expect(preview.candidates.map((c) => c.id)).toEqual([other.id]);
  const link = {
    id: first.id,
    other: other.id,
    version: 1,
    otherVersion: 1,
    undo: false,
    confirmed: true,
  } as const;
  await expect(as(boss, (s) => mergePair(s, { ...link, version: 2 }))).rejects.toThrow(
    'contact.conflict',
  );
  await as(boss, (s) => mergePair(s, link));
  expect(await as(boss, (s) => contacts(s, 'ali@example.com'))).toMatchObject([{ id: first.id }]);
  expect(await as(boss, (s) => contacts(s, 'احمدی'))).toMatchObject([{ id: first.id }]);
  const visible = await as(boss, (s) => contactById(s, first.id));
  expect(visible.identities).toHaveLength(2);
  await expect(as(boss, (s) => contactById(s, other.id))).rejects.toThrow('not_found');
  const notes = async (id: string) =>
    (await as(boss, (s) => timeline(s, id))).map((r) => r.note).filter(Boolean);
  expect(await notes(first.id)).toEqual(['دو', 'یک']);
  await as(boss, (s) => addNote(s, first.id, 'سه'));
  await as(boss, (s) => mergePair(s, { ...link, version: 2, otherVersion: 2, undo: true }));
  expect(await notes(first.id)).toEqual(['سه', 'یک']);
  expect(await notes(other.id)).toEqual(['دو']);
  expect((await as(boss, (s) => contactById(s, first.id))).identities).toHaveLength(1);
  expect(await as(boss, (s) => contacts(s))).toHaveLength(2);
});
it('does not expose duplicates, notes or identity data from another assignee', async () => {
  const { as, boss, branchId, businessId } = await shop();
  const seller = await newMember(owner, businessId, { role: 'seller', branches: [branchId] });
  const create = (user: string) =>
    as(user, (s) => createContact(s, { name: 'خریدار', branchId, emails: ['A@EXAMPLE.ORG'] }));
  const own = await create(seller);
  const hidden = await create(boss);
  await expect(as(seller, (s) => timeline(s, hidden.id))).rejects.toThrow('not_found');
  await expect(as(seller, (s) => addNote(s, hidden.id, 'متن'))).rejects.toThrow('not_found');
  await expect(as(seller, (s) => previewMerge(s, own.id))).rejects.toThrow('access.denied');
  expect((await as(boss, (s) => previewMerge(s, own.id))).candidates).toHaveLength(0);
  await expect(
    as(boss, (s) =>
      mergePair(s, {
        id: own.id,
        other: hidden.id,
        version: 1,
        otherVersion: 1,
        confirmed: true,
        undo: false,
      }),
    ),
  ).rejects.toThrow('not_found');
});

it('watches and mentions follow current access and never grant a customer', async () => {
  const { teamFeed, toggleWatch } = await import('@/lib/crm/team');
  const { as, businessId, branchId, boss, add } = await shop();
  const seller = await newMember(owner, businessId, { role: 'seller', branches: [branchId] });
  const { id } = await add('باران');
  await expect(as(seller, (s) => toggleWatch(s, id, 0))).rejects.toThrow('not_found');
  await expect(as(boss, (s) => addNote(s, id, 'خصوصی', { mentionedId: seller }))).rejects.toThrow(
    'not_found',
  );
  await as(boss, (s) => toggleWatch(s, id, 0));
  await expect(as(boss, (s) => toggleWatch(s, id, 0))).rejects.toThrow('contact.conflict');
  const manager = await newMember(owner, businessId, { role: 'manager' });
  await as(boss, (s) => addNote(s, id, 'خلاصه', { mentionedId: manager, handover: true }));
  expect((await as(manager, teamFeed)).mentions).toMatchObject([{ note: 'خلاصه' }]);
  expect((await as(boss, teamFeed)).watching).toHaveLength(1);
  expect((await as(seller, teamFeed)).mentions).toEqual([]);
  await as(boss, (s) => toggleWatch(s, id, 1));
  expect((await as(boss, teamFeed)).watching).toEqual([]);
  await as(boss, (s) => archiveContact(s, { id, version: 1 }, true, true));
  expect((await as(manager, teamFeed)).mentions).toEqual([]);
});

it('checks custom field visibility on writes, lists and saved filters and preserves hidden values', async () => {
  const { defineKind, saveEntry, recordSheet, findEntries, rememberView, myViews } =
    await import('@/lib/crm/custom');
  const { as, boss, branchId, businessId } = await shop();
  const seller = await newMember(owner, businessId, { role: 'seller', branches: [branchId] });
  const { id: contactId } = await as(seller, (s) => createContact(s, { name: 'مریم', branchId }));
  const spec = {
    name: 'مشخصات',
    single: true,
    fields: [
      { label: 'شهر', type: 'text' as const },
      { label: 'سقف', type: 'money' as const, restricted: true },
      { label: 'نوع', type: 'choice' as const, choices: ['خرید', 'فروش'] },
      { label: 'زمان', type: 'date' as const },
      { label: 'تعداد', type: 'number' as const },
      { label: 'طرف', type: 'relation' as const },
      { label: 'سند', type: 'file' as const },
    ],
  };
  await expect(as(seller, (s) => defineKind(s, spec))).rejects.toThrow('access.denied');
  const { id: kindId } = await as(boss, (s) => defineKind(s, spec));
  const entry = {
    kindId,
    contactId,
    data: { f0: 'شيراز', f1: '۱۲۳۴', f2: 'خرید', f3: '2026-12-25', f4: '۴', f5: contactId },
  };
  const id = await as(boss, (s) => saveEntry(s, entry));
  const selected = await as(seller, (s) => recordSheet(s, contactId));
  expect(selected.types[0]!.fields.map((f) => f.label)).not.toContain('سقف');
  expect(selected.entries[0]!.fields).not.toHaveProperty('f1');
  await expect(as(seller, (s) => saveEntry(s, { ...entry, id, version: 1 }))).rejects.toThrow(
    'access.denied',
  );
  const hidden = { kindId, field: 'f1', term: '1234' };
  await expect(as(seller, (s) => findEntries(s, hidden))).rejects.toThrow('access.denied');
  await expect(as(seller, (s) => rememberView(s, hidden, 'test'))).rejects.toThrow('access.denied');
  const city = { kindId, field: 'f0', term: 'شیراز' };
  await as(seller, (s) => rememberView(s, city, 'شهر'));
  expect(await as(seller, myViews)).toHaveLength(1);
  expect(await as(boss, myViews)).toHaveLength(0);
  expect(await as(seller, (s) => findEntries(s, city))).toMatchObject([{ id: contactId }]);
  await as(seller, (s) =>
    saveEntry(s, { kindId, contactId, id, version: 1, data: { f0: 'مشهد' } }),
  );
  expect((await as(boss, (s) => recordSheet(s, contactId))).entries[0]!.fields).toMatchObject({
    f0: 'مشهد',
    f1: '1234',
    f4: '4',
  });
  await expect(as(boss, (s) => saveEntry(s, { ...entry, id, version: 1 }))).rejects.toThrow(
    'crm.conflict',
  );
  for (const data of [
    { f2: 'نامعتبر' },
    { f6: contactId },
    { f3: '2026-02-30' },
    { f5: businessId },
  ] as Record<string, string>[]) {
    await expect(
      as(boss, (s) => saveEntry(s, { kindId, contactId, id, version: 2, data })),
    ).rejects.toThrow();
  }
});
