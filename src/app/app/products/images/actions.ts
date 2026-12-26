'use server';

import { notFound } from 'next/navigation';
import { z } from 'zod';
import type { FormResult } from '@/components/ui/form';
import { requireMember } from '@/lib/accounts/server';
import { withTenant } from '@/lib/db';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { CHUNK, type Transactions } from '@/lib/files/customer';
import { privateStore } from '@/lib/files/storage';
import { beginImage, matchImages, removeImage, scanImage, sendImagePart } from '@/lib/shop/images';
import { shopWork } from '../work';

async function access(businessId: string): Promise<Transactions> {
  if (!isForPilot()) notFound();
  const member = await requireMember();
  if (member.businessId !== businessId) throw new AppError('access.denied');
  return (fn) => withTenant({ businessId, actor: { type: 'user', id: member.person.userId } }, fn);
}

/** Which product each picture belongs to, by its name. */
export async function findOwners(business: string, names: string[], importId?: string) {
  const run = await access(business);
  return run((scope) => matchImages(scope, { names, importId }));
}

export async function startImage(
  business: string,
  meta: { productId: string; name: string; size: number; digest: string },
) {
  const run = await access(business);
  const row = await run((scope) => beginImage(scope, meta));
  const store = privateStore();
  try {
    await store.ready();
  } finally {
    store.close();
  }
  return { id: row.id, received: row.received, chunk: CHUNK };
}

export async function sendImage(business: string, id: string, offset: number, form: FormData) {
  const run = await access(business);
  const part = form.get('part');
  if (!(part instanceof File) || part.size > CHUNK) throw new AppError('shop.invalid');
  const store = privateStore();
  try {
    return await sendImagePart(run, store, {
      id: z.uuid().parse(id),
      offset,
      part: new Uint8Array(await part.arrayBuffer()),
    });
  } finally {
    store.close();
  }
}

export async function finishImage(business: string, id: string) {
  const run = await access(business);
  const store = privateStore();
  try {
    return await scanImage(run, store, z.uuid().parse(id));
  } finally {
    store.close();
  }
}

export async function dropImage(business: string, data: FormData): Promise<FormResult> {
  return shopWork(business, (scope) => removeImage(scope, String(data.get('id'))));
}
