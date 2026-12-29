import { notFound } from 'next/navigation';
import { requireMember } from '@/lib/accounts/server';
import { inboxStamp } from '@/lib/channels/receipts';
import { withTenant } from '@/lib/db';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';

/** Asked every few seconds by each open inbox, so it does as little as possible. See ../poll.tsx. */
export async function GET(request: Request) {
  if (!isForPilot()) notFound();
  const { businessId, person } = await requireMember();
  const id = new URL(request.url).searchParams.get('id');
  try {
    const stamp = await withTenant(
      { businessId, actor: { type: 'user', id: person.userId } },
      (scope) => inboxStamp(scope, id),
    );
    return new Response(stamp, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    // The page says it in words.
    if (error instanceof AppError) return new Response(null, { status: 403 });
    throw error;
  }
}
