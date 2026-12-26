import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { spend } from '@/lib/accounts/heavy';
import { requireProof } from '@/lib/accounts/proof';
import { withNext } from '@/lib/accounts/redirect';
import { requireMember } from '@/lib/accounts/server';
import { withTenant } from '@/lib/db';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import type { Transactions } from '@/lib/files/customer';
import { privateStore } from '@/lib/files/storage';
import { readExport } from '@/lib/pilot/archive';
import { requireOwner } from '@/lib/pilot/owners';

/** The file of the full export, for an owner of this business who has just shown who it is. */
export async function GET(request: Request) {
  if (!isForPilot()) notFound();
  const { businessId, person } = await requireMember();
  const query = new URL(request.url).searchParams;
  const id = z.uuid().safeParse(query.get('id')).data;
  if (!id || query.get('business') !== businessId) notFound();
  if (!person.provedNow) redirect(withNext('/app/account/prove', '/app/pilot/data'));
  const run: Transactions = (fn) =>
    withTenant({ businessId, actor: { type: 'user', id: person.userId } }, fn);
  const store = privateStore();
  try {
    await run((s) => requireOwner(s, requireProof(person)));
    await spend(person.userId, 'export');
    const file = await readExport(run, store, id);
    return new Response(Buffer.from(file), {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': 'attachment; filename="crm-export.zip"',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    if (error.code === 'limit.reached') return new Response(null, { status: 429 });
    notFound();
  } finally {
    store.close();
  }
}
