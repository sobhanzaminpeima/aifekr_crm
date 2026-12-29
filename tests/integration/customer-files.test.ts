import { expect, it } from 'vitest';
import {
  beginFile,
  sendChunk,
  downloadFile,
  scanFile,
  CHUNK,
  digestOf,
  type Transactions,
} from '@/lib/files/customer';
import { privateStore } from '@/lib/files/storage';
import { createContact } from '@/lib/crm/contacts';
import { connect, newBusinesses, testDatabase } from '../support/database';
import { newMember, newBranch } from '../support/members';

it('resumes private storage after interruption and requires both scan and current authorization', async () => {
  const owner = await connect('owner');
  const db = testDatabase(2);
  const store = privateStore();
  const clean = async () => 'clean' as const;
  try {
    await store.ensureLocal();
    const [a, b] = (await newBusinesses(owner, 2)) as [string, string];
    const branchId = await newBranch(owner, a);
    const account = async (businessId: string, restricted = false): Promise<Transactions> => {
      const id = await newMember(
        owner,
        businessId,
        restricted ? { role: 'seller', branches: [branchId] } : { role: 'owner' },
      );
      return (fn) => db.withTenant({ businessId, actor: { type: 'user', id } }, fn);
    };
    const run = await account(a),
      other = await account(b),
      teammate = await account(a, true);
    const { id: contactId } = await run((s) => createContact(s, { name: 'مریم', branchId }));
    const bytes = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(CHUNK, 32)]);
    const metadata = { name: 'test.pdf', size: bytes.length, digest: digestOf(bytes), contactId };
    const { id, businessId } = await run((s) => beginFile(s, metadata));
    await sendChunk(run, store, id, 0, bytes.subarray(0, CHUNK));
    expect((await run((s) => beginFile(s, metadata))).received).toBe(CHUNK);
    await expect(sendChunk(other, store, id, CHUNK, bytes.subarray(CHUNK))).rejects.toThrow(
      'not_found',
    );
    await sendChunk(run, store, id, CHUNK, bytes.subarray(CHUNK));
    expect(await scanFile(run, store, id)).toBe('locked');
    await expect(downloadFile(run, store, id)).rejects.toThrow('not_found');
    expect(await scanFile(run, store, id, clean)).toBe('clean');
    await expect(downloadFile(other, store, id)).rejects.toThrow('not_found');
    await expect(downloadFile(teammate, store, id)).rejects.toThrow('not_found');
    expect(digestOf((await downloadFile(run, store, id)).bytes)).toBe(metadata.digest);
    await store.discard(businessId + '/' + id + '/approved');
    for (const content of ['wrong format', '%PDF-1.4\nblocked']) {
      const part = Buffer.from(content);
      const item = await run((s) =>
        beginFile(s, { ...metadata, digest: digestOf(part), size: part.length }),
      );
      await sendChunk(run, store, item.id, 0, part);
      expect(
        await scanFile(
          run,
          store,
          item.id,
          content.startsWith('%') ? async () => 'blocked' : clean,
        ),
      ).toBe('blocked');
      await expect(downloadFile(run, store, item.id)).rejects.toThrow('not_found');
    }
  } finally {
    store.close();
    await owner.end();
    await db.close();
  }
});
