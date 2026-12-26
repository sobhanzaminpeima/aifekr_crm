import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { authorize } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { todayOf } from '@/lib/invoices/common';
import { seesGoods } from '@/lib/invoices/goods';
import { quoteById } from '@/lib/invoices/quotes';
import { formatNumber } from '@/lib/text/digits';
import { orNothing } from '../../../invoices/parts';
import { Head } from '../../../products/parts';
import { Blocked } from '../../../settings/blocked';
import { look } from '../../../settings/work';
import { QuoteForm } from '../../form';

export default async function EditQuote({ params }: { params: Promise<{ id: string }> }) {
  if (!isForPilot()) notFound();
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const { why, found } = await look(async (scope, { access }) => {
    await authorize(scope, 'quote.edit');
    return {
      business: scope.businessId,
      row: await orNothing(() => quoteById(scope, id)),
      place: await todayOf(scope),
      goods: seesGoods(access),
    };
  });
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, row, place, goods } = found;
  if (row.state === 'converted' || !row.may.edit) redirect('/app/quotes/' + id);
  const { shown } = row;
  const title = t('invoice.quote.one', { number: row.number });
  return (
    <div className="grid min-w-0 max-w-3xl gap-8">
      <Head
        title={`${t('invoice.edit')} ${title}`}
        back={{ href: '/app/quotes/' + id, label: title }}
      />
      {shown.sentAt && (
        <p className="-mt-4 text-secondary">
          {t('invoice.quote.editHint', { round: formatNumber(row.round + 1, t.locale) })}
        </p>
      )}
      <QuoteForm
        key={row.version}
        {...{ business, place, goods, t }}
        currency={row.currency}
        paper={{
          id,
          version: row.version,
          title: row.title,
          buyer: shown.buyer,
          // A day that is over cannot be kept: the field starts empty, and the usual time counts.
          validUntil: shown.validUntil < place.today ? null : shown.validUntil,
          note: shown.note,
          lines: shown.lines,
          hand: shown.hand,
          shipping: shown.shipping,
        }}
      />
    </div>
  );
}
