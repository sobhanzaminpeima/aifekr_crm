import { z } from 'zod';
import { requireMember } from '@/lib/accounts/server';
import { withTenant } from '@/lib/db';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { writeErrorFile } from '@/lib/import/write-csv';
import { productImportErrors } from '@/lib/shop/import';
import { reasonText } from '../reasons';

/** The rows with a problem, to correct them and to import only them again. */
export async function GET(request: Request) {
  if (!isForPilot()) return new Response(null, { status: 404 });
  const query = new URL(request.url).searchParams;
  const id = z.uuid().safeParse(query.get('id')).data;
  const { businessId, person } = await requireMember();
  if (!id || businessId !== query.get('business')) return new Response(null, { status: 404 });
  try {
    const { headers, lines } = await withTenant(
      { businessId, actor: { type: 'user', id: person.userId } },
      (scope) => productImportErrors(scope, id),
    );
    const t = await getT();
    const chunks: Uint8Array[] = [];
    for await (const chunk of writeErrorFile(
      headers,
      lines,
      { row: t('shop.import.row'), reasons: t('shop.import.problems') },
      (problems) => problems.map(({ reason }) => reasonText(reason, t)).join(' · '),
    ))
      chunks.push(chunk);
    return new Response(Buffer.concat(chunks), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="products-to-correct.csv"',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    if (
      error instanceof AppError &&
      ['not_found', 'access.denied', 'module.off'].includes(error.code)
    )
      return new Response(null, { status: 404 });
    throw error;
  }
}
