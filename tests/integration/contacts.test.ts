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
