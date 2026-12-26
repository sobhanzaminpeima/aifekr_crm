import { z } from 'zod';
import { database } from '@/lib/db';
import { brandOfHost } from '@/lib/resellers/provider';

export const dynamic = 'force-dynamic';

/**
 * For the web server before us, which asks before it gets a certificate for an unknown name. Only a
 * proved domain of a reseller gets one. The web server passes no visitor on to this address
 * (ops/pilot/Caddyfile), and the answer says no more than a visit to that domain does.
 */
export async function GET(request: Request) {
  const none = new Response(null, { status: 404 });
  const name = z
    .string()
    .max(253)
    .regex(/^[a-z0-9.-]+$/)
    .safeParse(new URL(request.url).searchParams.get('domain')?.toLowerCase());
  if (!name.success || !(await brandOfHost(database(), name.data))) return none;
  return new Response('ok', { headers: { 'Cache-Control': 'no-store' } });
}
