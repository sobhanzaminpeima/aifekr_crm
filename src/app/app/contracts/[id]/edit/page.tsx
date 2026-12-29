import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { authorize } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { todayOf } from '@/lib/invoices/common';
import { contractById } from '@/lib/invoices/contracts';
import { formatNumber } from '@/lib/text/digits';
import { orNothing } from '../../../invoices/parts';
import { Head } from '../../../products/parts';
import { Blocked } from '../../../settings/blocked';
import { look } from '../../../settings/work';
import { ContractForm } from '../../form';

export default async function EditContract({ params }: { params: Promise<{ id: string }> }) {
  if (!isForPilot()) notFound();
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const { why, found } = await look(async (scope) => {
    await authorize(scope, 'contract.edit');
    return {
      business: scope.businessId,
      row: await orNothing(() => contractById(scope, id)),
      place: await todayOf(scope),
    };
  });
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, row, place } = found;
  if (!row.mayEdit || row.status === 'signed' || row.status === 'cancelled')
    redirect('/app/contracts/' + id);
  const title = t('invoice.contract.one', { number: row.number });
  return (
    <div className="grid min-w-0 max-w-3xl gap-8">
      <Head
        title={`${t('invoice.edit')} ${title}`}
        back={{ href: '/app/contracts/' + id, label: title }}
      />
      {row.shown.sentAt && (
        <p className="-mt-4 text-secondary">
          {t('invoice.quote.editHint', { round: formatNumber(row.round + 1, t.locale) })}
        </p>
      )}
      <ContractForm
        key={row.version}
        {...{ business, place, t }}
        paper={{
          id,
          version: row.version,
          title: row.title,
          body: row.shown.body,
          values: row.shown.values,
          missing: row.shown.missing,
          startsOn: row.startsOn,
          endsOn: row.endsOn,
        }}
      />
    </div>
  );
}
