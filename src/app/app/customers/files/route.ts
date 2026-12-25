import { notFound } from 'next/navigation';
import { requireMember } from '@/lib/accounts/server';
import { withTenant } from '@/lib/db';
import { isForDevelopers } from '@/lib/developer';
import { downloadFile } from '@/lib/files/customer';
import { privateStore } from '@/lib/files/storage';
import { AppError } from '@/lib/errors';
import { z } from 'zod';
export async function GET(req: Request) {
  if (!isForDevelopers()) notFound();
  const q = new URL(req.url).searchParams;
  const member = await requireMember();
  const id = z.uuid().safeParse(q.get('id')).data;
  if (member.businessId !== q.get('business') || !id) notFound();
  const store = privateStore();
  try {
    const file = await downloadFile(
      (fn) =>
        withTenant(
          { businessId: member.businessId, actor: { type: 'user', id: member.person.userId } },
          fn,
        ),
      store,
      id,
    );
    return new Response(Buffer.from(file.bytes), {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Cache-Control': 'private, no-store',
        'Content-Disposition':
          "attachment; filename*=UTF-8''" + encodeURIComponent(file.name).replaceAll("'", '%27'),
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  } finally {
    store.close();
  }
}
