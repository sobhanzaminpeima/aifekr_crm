import { notFound } from 'next/navigation';
import { z } from 'zod';
import { ButtonLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { allows, authorize } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { payer, todayOf } from '@/lib/invoices/common';
import { payers } from '@/lib/invoices/invoices';
import { quoteById } from '@/lib/invoices/quotes';
import { contractTemplates } from '@/lib/invoices/templates';
import { ChooseCustomer, ForCustomer, one, orNothing, type Query } from '../../invoices/parts';
import { Head } from '../../products/parts';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { ContractForm } from '../form';

const PAGE = '/app/contracts/new';
/** For whom, from which text, and then the text itself. */
export default async function NewContract({ searchParams }: { searchParams: Query }) {
  if (!isForPilot()) notFound();
  const query = await searchParams;
  const q = one(query.q);
  const customer = z.uuid().safeParse(query.customer).data;
  const quoteId = z.uuid().safeParse(query.quote).data;
  const { why, found } = await look(async (scope, { access }) => {
    const grant = await authorize(scope, 'contract.edit');
    return {
      business: scope.businessId,
      people: customer ? [] : await payers(scope, 'contract.edit', q),
      contact: customer ? await orNothing(() => payer(scope, grant, customer)) : null,
      quote: quoteId ? await orNothing(() => quoteById(scope, quoteId)) : null,
      templates: await contractTemplates(scope),
      place: await todayOf(scope),
      mayAdd: allows(access, 'customer.edit'),
    };
  });
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, people, contact, quote, templates, place, mayAdd } = found;
  const texts = [
    ...templates.own.map((text) => ({ ...text, group: 'own' as const })),
    ...templates.starters.map((text, index) => ({
      ...text,
      id: `starter-${index}`,
      group: 'starter' as const,
    })),
  ];
  const chosen = texts.find(({ id }) => id === query.template) ?? (texts.length === 1 && texts[0]);
  return (
    <div className="grid min-w-0 max-w-3xl gap-8">
      <Head
        title={t('invoice.contract.make')}
        back={{ href: '/app/contracts', label: t('invoice.contract.title') }}
      />
      {!contact ? (
        <ChooseCustomer {...{ q, people, mayAdd, t }} page={PAGE} />
      ) : (
        <>
          <ForCustomer name={contact.name} page={PAGE} t={t} />
          {texts.length > 1 && (
            <Section title={t('invoice.contract.template')}>
              {(['own', 'starter'] as const).map((group) => {
                const rows = texts.filter((text) => text.group === group);
                return (
                  rows.length > 0 && (
                    <div key={group} className="grid gap-2">
                      <h3 className="text-sm text-secondary">{t(`invoice.contract.${group}`)}</h3>
                      <ul className="flex flex-wrap gap-2">
                        {rows.map(({ id, name }) => (
                          <li key={id}>
                            <ButtonLink
                              href={{
                                pathname: PAGE,
                                query: { customer: contact.id, quote: quoteId ?? '', template: id },
                              }}
                              aria-current={(chosen && id === chosen.id) || undefined}
                              className="aria-[current]:border-accent aria-[current]:bg-accent-soft"
                            >
                              {name}
                            </ButtonLink>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )
                );
              })}
            </Section>
          )}
          {chosen && (
            <ContractForm
              key={chosen.id}
              {...{ business, place, t, quoteId }}
              contactId={contact.id}
              paper={{
                title: quote?.title ?? chosen.name,
                body: chosen.body,
                values: {},
                missing: [],
                startsOn: place.today,
                endsOn: null,
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
