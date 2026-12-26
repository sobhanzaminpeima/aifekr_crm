import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { authorize } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { todayOf } from '@/lib/invoices/common';
import { seesGoods } from '@/lib/invoices/goods';
import { invoiceById } from '@/lib/invoices/invoices';
import { readHand } from '@/lib/invoices/quotes';
import { Head } from '../../../products/parts';
import { Blocked } from '../../../settings/blocked';
import { look } from '../../../settings/work';
import { InvoiceForm } from '../../form';
import { orNothing } from '../../parts';

export default async function EditInvoice({ params }: { params: Promise<{ id: string }> }) {
  if (!isForPilot()) notFound();
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const { why, found } = await look(async (scope, { access }) => {
    await authorize(scope, 'invoice.edit');
    return {
      business: scope.businessId,
      row: await orNothing(() => invoiceById(scope, id)),
      place: await todayOf(scope),
      goods: seesGoods(access),
    };
  });
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, row, place, goods } = found;
  if (row.status !== 'draft' || !row.may.edit) redirect('/app/invoices/' + id);
  return (
    <div className="grid min-w-0 max-w-3xl gap-8">
      <Head
        title={t('invoice.form.editTitle')}
        back={{ href: '/app/invoices/' + id, label: t('invoice.draftOne') }}
      />
      <InvoiceForm
        key={row.version}
        {...{ business, place, goods, t }}
        currency={row.currency}
        paper={{
          id,
          version: row.version,
          isOfOrder: row.order !== null,
          buyer: row.buyer,
          dueOn: row.dueOn,
          note: row.note,
          lines: row.lines,
          hand: row.order ? null : readHand(row.rule),
          shipping: row.shipping,
        }}
      />
    </div>
  );
}
