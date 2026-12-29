import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { spend } from '@/lib/accounts/heavy';
import { requireProof, type Proof } from '@/lib/accounts/proof';
import { withNext } from '@/lib/accounts/redirect';
import type { SignedIn } from '@/lib/accounts/session';
import { withTenant, type TenantScope } from '@/lib/db';
import { AppError } from '@/lib/errors';
import type { Transactions } from '@/lib/files/customer';
import { privateStore } from '@/lib/files/storage';
import { readExport } from '@/lib/pilot/archive';

/** The ZIP of one export, for an owner who has just shown who it is. `check` says which owner. */
export async function exportFile(
  request: Request,
  { businessId, person, page }: { businessId: string; person: SignedIn; page: string },
  check: (s: TenantScope, proof: Proof) => Promise<void>,
): Promise<Response> {
  const id = z.uuid().safeParse(new URL(request.url).searchParams.get('id')).data;
  if (!id) notFound();
  if (!person.provedNow) redirect(withNext('/app/account/prove', page));
  const run: Transactions = (fn) =>
    withTenant({ businessId, actor: { type: 'user', id: person.userId } }, fn);
  const store = privateStore();
  try {
    await run((s) => check(s, requireProof(person)));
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
