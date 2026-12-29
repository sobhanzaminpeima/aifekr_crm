import { notFound } from 'next/navigation';
import { z } from 'zod';
import { Section } from '@/components/ui/card';
import { ButtonLink } from '@/components/ui/button';
import { allows } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { todayOf } from '@/lib/invoices/common';
import { buyerFor, seesGoods } from '@/lib/invoices/goods';
import { payers } from '@/lib/invoices/invoices';
import { moneySetting } from '@/lib/invoices/setting';
import { quoteTemplates } from '@/lib/invoices/templates';
import { ChooseCustomer, ForCustomer, one, orNothing, type Query } from '../../invoices/parts';
import { Head } from '../../products/parts';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { QuoteForm } from '../form';

const PAGE = '/app/quotes/new';
export default async function NewQuote({ searchParams }: { searchParams: Query }) {
  if (!isForPilot()) notFound();
  const query = await searchParams;
  const q = one(query.q);
  const customer = z.uuid().safeParse(query.customer).data;
  const dealId = z.uuid().safeParse(query.deal).data;
  const { why, found } = await look(async (scope, { access }) => ({
    business: scope.businessId,
    people: customer ? [] : await payers(scope, 'quote.edit', q),
    contact: customer ? await orNothing(() => buyerFor(scope, 'quote.edit', customer)) : null,
    templates: await quoteTemplates(scope),
    currency: (await moneySetting(scope)).currency,
    place: await todayOf(scope),
    goods: seesGoods(access),
    mayAdd: allows(access, 'customer.edit'),
  }));
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, people, contact, templates, currency, place, goods, mayAdd } = found;
  const chosen = templates.find(({ id }) => id === query.template);
  return (
    <div className="grid min-w-0 max-w-3xl gap-8">
      <Head
        title={t('invoice.quote.make')}
        back={{ href: '/app/quotes', label: t('invoice.quote.title') }}
      />
      {contact ? (
        <>
          <ForCustomer name={contact.buyer.name} page={PAGE} t={t} />
          {templates.length > 0 && (
            <Section title={t('invoice.form.template')}>
              <ul className="flex flex-wrap gap-2">
                {templates.map(({ id, name }) => (
                  <li key={id}>
                    <ButtonLink
                      href={{
                        pathname: PAGE,
                        query: { customer: contact.id, template: id, deal: dealId ?? '' },
                      }}
                      aria-current={id === chosen?.id || undefined}
                      className="aria-[current]:border-accent aria-[current]:bg-accent-soft"
                    >
                      {name}
                    </ButtonLink>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          <QuoteForm
            key={chosen?.id}
            {...{ business, currency, place, goods, t, dealId }}
            contactId={contact.id}
            paper={{
              title: chosen?.name ?? '',
              buyer: contact.buyer,
              validUntil: null,
              note: chosen?.note ?? '',
              lines: chosen?.lines ?? [],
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
