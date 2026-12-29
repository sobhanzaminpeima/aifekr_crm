import { notFound } from 'next/navigation';
import { z } from 'zod';
import { allows } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { todayOf } from '@/lib/invoices/common';
import { buyerFor, seesGoods } from '@/lib/invoices/goods';
import { payers } from '@/lib/invoices/invoices';
import { moneySetting } from '@/lib/invoices/setting';
import { Head } from '../../products/parts';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { InvoiceForm } from '../form';
import { ChooseCustomer, ForCustomer, one, orNothing, type Query } from '../parts';

const PAGE = '/app/invoices/new';
export default async function NewInvoice({ searchParams }: { searchParams: Query }) {
  if (!isForPilot()) notFound();
  const query = await searchParams;
  const q = one(query.q);
  const customer = z.uuid().safeParse(query.customer).data;
  const { why, found } = await look(async (scope, { access }) => ({
    business: scope.businessId,
    people: customer ? [] : await payers(scope, 'invoice.edit', q),
    contact: customer ? await orNothing(() => buyerFor(scope, 'invoice.edit', customer)) : null,
    currency: (await moneySetting(scope)).currency,
    place: await todayOf(scope),
    goods: seesGoods(access),
    mayAdd: allows(access, 'customer.edit'),
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, people, contact, currency, place, goods, mayAdd } = found;
  return (
    <div className="grid min-w-0 max-w-3xl gap-8">
      <Head
        title={t('invoice.form.newTitle')}
        back={{ href: '/app/invoices', label: t('invoice.title') }}
      />
      {contact ? (
        <>
          <ForCustomer name={contact.buyer.name} page={PAGE} t={t} />
          <InvoiceForm
            {...{ business, currency, place, goods, t }}
            contactId={contact.id}
            paper={{
              buyer: contact.buyer,
              dueOn: null,
              note: '',
              lines: [],
              hand: null,
              shipping: 0n,
            }}
          />
        </>
      ) : (
        <ChooseCustomer {...{ q, people, mayAdd, t }} page={PAGE} />
      )}
    </div>
  );
}
