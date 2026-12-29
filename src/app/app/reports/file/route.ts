import { Readable } from 'node:stream';
import { notFound, redirect } from 'next/navigation';
import { spend } from '@/lib/accounts/heavy';
import { requireProof } from '@/lib/accounts/proof';
import { withNext } from '@/lib/accounts/redirect';
import { requireMember } from '@/lib/accounts/server';
import { withTenant } from '@/lib/db';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { writeCsv } from '@/lib/import/write-csv';
import { money, toDecimalText } from '@/lib/money';
import { placeAndDay, reportForFile } from '@/lib/reports';
import { REPORTS, rowName, specOf, viewOf } from '../work';

/** The rows of a report as a file. Data leaves the program here, so the person proves who it is. */
export async function GET(request: Request) {
  if (!isForPilot()) notFound();
  const member = await requireMember();
  const { businessId, person } = member;
  const query = Object.fromEntries(new URL(request.url).searchParams);
  if (query.business !== businessId) notFound();
  const actor = { type: 'user', id: person.userId } as const;
  const { calendar } = await withTenant({ businessId, actor }, placeAndDay);
  const read = specOf(query, calendar);
  if (!read) redirect(REPORTS);
  if (!person.provedNow) redirect(withNext('/app/account/prove', viewOf(read.spec)));
  const proof = requireProof(person);
  try {
    await spend(person.userId, 'export');
    const report = await withTenant({ businessId, actor }, (s) =>
      reportForFile(s, read.spec, proof),
    );
    const t = await getT();
    const { currency, spec } = report;
    const value = (amount: bigint) =>
      currency ? toDecimalText(money(amount, currency)) : String(amount);
    const head = [t(`reports.by.${spec.by}`), t(`reports.measures.${spec.measure}`)];
    const rows = [
      ...report.rows.map((row) => [rowName(t, report, row), value(row.value)]),
      [t('reports.result.total'), value(report.total)],
    ];
    return new Response(
      Readable.toWeb(Readable.from(writeCsv(head, rows))) as ReadableStream<Uint8Array>,
      {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="report.csv"',
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      },
    );
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return new Response(null, { status: error.code === 'access.denied' ? 403 : 429 });
  }
}
