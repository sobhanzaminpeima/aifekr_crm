'use server';
import { notFound } from 'next/navigation';
import { requireMember } from '@/lib/accounts/server';
import { withTenant } from '@/lib/db';
import { isForDevelopers } from '@/lib/developer';
import { beginFile, sendChunk, scanFile, CHUNK, type Transactions } from '@/lib/files/customer';
import { privateStore } from '@/lib/files/storage';
import { AppError } from '@/lib/errors';
import { z } from 'zod';
async function access(businessId: string): Promise<Transactions> {
  if (!isForDevelopers()) notFound();
  const member = await requireMember();
  if (member.businessId !== businessId) throw new AppError('access.denied');
  return (fn) => withTenant({ businessId, actor: { type: 'user', id: member.person.userId } }, fn);
}
export async function startUpload(
  business: string,
  meta: { contactId: string; name: string; size: number; digest: string },
) {
  const run = await access(business);
  const row = await run((s) => beginFile(s, meta));
  const store = privateStore();
  try {
    await store.ensureLocal();
  } finally {
    store.close();
  }
  return { id: row.id, received: row.received, chunk: CHUNK };
}
export async function uploadPart(business: string, id: string, offset: number, form: FormData) {
  const run = await access(business);
  const part = form.get('part');
  if (!(part instanceof File) || part.size > CHUNK) throw new AppError('crm.invalid');
  const store = privateStore();
  try {
    return await sendChunk(
      run,
      store,
      z.uuid().parse(id),
      offset,
      new Uint8Array(await part.arrayBuffer()),
    );
  } finally {
    store.close();
  }
}
export async function finishUpload(business: string, id: string) {
  const run = await access(business);
  const store = privateStore();
  try {
    return await scanFile(run, store, id);
  } finally {
    store.close();
  }
}
