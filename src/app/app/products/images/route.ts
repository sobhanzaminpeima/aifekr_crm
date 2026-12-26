import { notFound } from 'next/navigation';
import { z } from 'zod';
import { requireMember } from '@/lib/accounts/server';
import { withTenant } from '@/lib/db';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { privateStore } from '@/lib/files/storage';
import { readImage } from '@/lib/shop/images';

const TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

/** One picture that the scanner has passed. All others do not exist here. */
export async function GET(request: Request) {
  if (!isForPilot()) notFound();
  const query = new URL(request.url).searchParams;
  const member = await requireMember();
  const id = z.uuid().safeParse(query.get('id')).data;
  if (member.businessId !== query.get('business') || !id) notFound();
  const actor = { type: 'user' as const, id: member.person.userId };
  const store = privateStore();
  try {
    const { name, bytes } = await readImage(
      (fn) => withTenant({ businessId: member.businessId, actor }, fn),
      store,
      id,
    );
    return new Response(Buffer.from(bytes), {
      headers: {
        'Content-Type': TYPES[name.split('.').at(-1)!.toLowerCase()] ?? 'application/octet-stream',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    if (error instanceof AppError) notFound();
    throw error;
  } finally {
    store.close();
  }
}
