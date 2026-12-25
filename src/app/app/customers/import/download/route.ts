import { z } from 'zod';
import { isForDevelopers } from '@/lib/developer';
import { requireMember } from '@/lib/accounts/server';
import { withTenant } from '@/lib/db';
import { AppError } from '@/lib/errors';
import { importErrors } from '@/lib/crm/import-service';
import { writeErrorFile } from '@/lib/import/write-csv';
import { getT } from '@/lib/i18n/server';
export async function GET(request: Request) {
  if (!isForDevelopers()) return new Response(null, { status: 404 });
  const query = new URL(request.url).searchParams;
  const id = z.uuid().safeParse(query.get('id')).data;
  const member = await requireMember();
  const businessId = member.businessId;
  if (!id || businessId !== query.get('business')) return new Response(null, { status: 404 });
  try {
    const { headers, lines } = await withTenant(
      { businessId, actor: { type: 'user', id: member.person.userId } },
      (s) => importErrors(s, id),
    );
    const t = await getT();
    const chunks: Uint8Array[] = [];
    for await (const chunk of writeErrorFile(
      headers,
      lines,
      {
        row: t('crm.rowNumber'),
        reasons: t('crm.issues'),
      },
      (problems) =>
        problems.map((p) => t(`crm.reasons.${p.reason}`) + ' (' + p.reason + ')').join(' · '),
    ))
      chunks.push(chunk);
    return new Response(Buffer.concat(chunks), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="errors.csv"',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (e) {
    if (e instanceof AppError && ['not_found', 'access.denied'].includes(e.code))
      return new Response(null, { status: 404 });
    throw e;
  }
}
