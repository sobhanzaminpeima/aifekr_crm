import { notFound } from 'next/navigation';
import { spend } from '@/lib/accounts/heavy';
import { requireMember } from '@/lib/accounts/server';
import { withTenant, type TenantScope } from '@/lib/db';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import type { Ready } from '@/lib/invoices/files';

const HIDDEN = ['access.denied', 'module.off', 'not_found'];
/** One paper as a PDF for the signed-in person. It is made anew each time and kept nowhere. */
export async function paperResponse(work: (scope: TenantScope) => Promise<Ready>) {
  if (!isForPilot()) notFound();
  const { businessId, person } = await requireMember();
  try {
    await spend(person.userId, 'paper');
    const { name, make } = await withTenant(
      { businessId, actor: { type: 'user', id: person.userId } },
      work,
    );
    return new Response(new Uint8Array(await make()), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${name}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    if (error instanceof AppError && error.code === 'limit.reached')
      return new Response(null, { status: 429 });
    if (error instanceof AppError && HIDDEN.includes(error.code)) notFound();
    throw error;
  }
}
/** `?round=2` is an older version of the paper. */
export const roundIn = (request: Request): number | undefined => {
  const text = new URL(request.url).searchParams.get('round') ?? '';
  return /^[1-9]\d{0,3}$/.test(text) ? Number(text) : undefined;
};
export async function idIn(params: Promise<{ id: string }>): Promise<string> {
  const { id } = await params;
  if (!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(id)) notFound();
  return id;
}
