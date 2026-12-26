import { accessOf } from '@/lib/access';
import { raiseAlert } from '@/lib/alerts';
import { writeAudit } from '@/lib/audit';
import type { TenantScope } from '@/lib/db';
import { ownersOf } from '@/lib/pilot/owners';
import { audited } from '@/lib/shop/common';
import { wordsFor } from '@/lib/shop/notices';
import type { Locale } from '@/lib/i18n/locale';
import { localDigits } from '@/lib/text/digits';
import { isolateLtr } from '@/lib/text/direction';
import { owedOf } from './balance';
import { note } from './common';
import type { InvoiceRow } from './invoices';

/** "1405-12": the year and the number together are never given twice. */
export const numberOf = ({ year, number }: { year: number | null; number: number | null }) =>
  number === null ? '' : `${year}-${number}`;

/** The same inside a sentence: without the marks, Persian letters before it would turn it around. */
export const numberIn = (
  row: { year: number | null; number: number | null },
  locale: Locale,
): string => isolateLtr(localDigits(numberOf(row), locale));

/** Money of an invoice that has no order. The caller holds the invoice. */
export async function addPaid(
  scope: TenantScope,
  invoice: InvoiceRow,
  amount: bigint,
  method: string,
): Promise<InvoiceRow> {
  const row = await scope.tx.invoice.update({
    where: { id: invoice.id },
    data: { paid: { increment: amount }, version: { increment: 1 } },
  });
  await note(scope, 'invoice', row.id, 'paid', { amount: amount.toString(), method });
  await writeAudit(scope, {
    action: 'invoice.paid',
    targetType: 'Invoice',
    targetId: row.id,
    after: { number: numberOf(row), paid: audited(row.paid, row.currency), method },
  });
  return row;
}

/** Whoever it belongs to. When that person works here no more, the owners of the business. */
export const whoLooks = async (scope: TenantScope, ownerId: string): Promise<string[]> =>
  (await accessOf({ ...scope, actor: { type: 'user', id: ownerId } }))
    ? [ownerId]
    : ownersOf(scope);

/** Tells whoever has to look at the invoice. */
export async function tellOwner(
  scope: TenantScope,
  invoice: InvoiceRow,
  kind: 'invoice_paid' | 'invoice_problem',
): Promise<void> {
  const { t, shop } = await wordsFor(scope);
  for (const userId of await whoLooks(scope, invoice.ownerId))
    await raiseAlert(scope, userId, kind, {
      business: shop,
      number: numberIn(invoice, t.locale),
    });
}
export const paidKind = (invoice: InvoiceRow) =>
  owedOf(invoice) > 0n ? 'invoice_problem' : 'invoice_paid';
