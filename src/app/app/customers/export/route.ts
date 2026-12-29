import { Readable } from 'node:stream';
import { notFound, redirect } from 'next/navigation';
import { isForPilot } from '@/lib/developer';
import { requireMember } from '@/lib/accounts/server';
import { spend } from '@/lib/accounts/heavy';
import { requireProof } from '@/lib/accounts/proof';
import { withNext } from '@/lib/accounts/redirect';
import { withTenant } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { exportPage } from '@/lib/crm/export-customers';
import { writeCsv } from '@/lib/import/write-csv';
import { getT } from '@/lib/i18n/server';

export async function GET(request: Request) {
  if (!isForPilot()) notFound();
  const member = await requireMember();
  const { businessId, person } = member;
  if (new URL(request.url).searchParams.get('business') !== businessId) notFound();
  if (!person.provedNow) redirect(withNext('/app/account/prove', '/app/customers'));
  const proof = requireProof(person);
  try {
    await spend(person.userId, 'export');
  } catch (error) {
    if (error instanceof AppError) return new Response(null, { status: 429 });
    throw error;
  }
  const read = (before?: string) =>
    withTenant({ businessId, actor: { type: 'user', id: person.userId } }, (s) =>
      exportPage(s, proof, before),
    );
  try {
    const first = await read();
    async function* rows() {
      let batch = first;
      for (;;) {
        yield* batch.lines;
        if (!batch.next || request.signal.aborted) return;
        batch = await read(batch.next);
      }
    }
    const t = await getT();
    const stream = Readable.from(
      writeCsv(
        [
          t('crm.columns.fullName'),
          t('crm.columns.phone'),
          t('crm.columns.email'),
          t('crm.columns.tags'),
        ],
        rows(),
      ),
    );
    return new Response(Readable.toWeb(stream) as ReadableStream<Uint8Array>, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="customers.csv"',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (e) {
    if (e instanceof AppError && e.code === 'access.denied') notFound();
    throw e;
  }
}
