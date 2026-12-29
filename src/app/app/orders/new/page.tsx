import { ChevronLeft } from 'lucide-react';
import NextLink from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { allows, authorize } from '@/lib/access';
import { contacts } from '@/lib/crm/contacts';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { products } from '@/lib/shop/catalog';
import { shopSetting } from '@/lib/shop/setting';
import { zoneChoices } from '@/lib/shop/shipping';
import { forCustomer } from '../../deals/work';
import { Head } from '../../products/parts';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { handHint } from '../limit';
import { NewOrderForm } from './form';

const SHOWN = 12;

/** Two short steps: for whom, then how many of what. */
export default async function NewOrder({
  searchParams,
}: {
  searchParams: Promise<{ customer?: string; q?: string }>;
}) {
  if (!isForPilot()) notFound();
  const query = await searchParams;
  const customerId = z.uuid().safeParse(query.customer).data;
  const q = typeof query.q === 'string' ? query.q.slice(0, 200) : '';
  const { why, found } = await look(async (scope, { access }) => {
    await authorize(scope, 'order.edit');
    const customer = customerId ? await forCustomer(scope, customerId) : null;
    const goods = await products(scope, { status: 'active' });
    const setting = await shopSetting(scope);
    return {
      business: scope.businessId,
      access,
      goods: goods.slice(0, SHOWN).map(({ id, name }) => ({ id, name })),
      setting: { currency: setting.currency, handLimit: setting.handLimit },
      customer,
      zones: customer ? await zoneChoices(scope, customer.branchId) : [],
      people: customerId ? [] : (await contacts(scope, q)).slice(0, SHOWN),
      add: allows(access, 'customer.edit'),
    };
  });
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { customer, people, setting, goods } = found;
  const back = { href: '/app/orders', label: t('shop.orders.title') };
  if (customer)
    return (
      <div className="grid min-w-0 max-w-4xl gap-8">
        <Head title={t('shop.orders.make')} back={back} />
        <p className="-mt-5 flex flex-wrap items-center gap-x-4">
          <span className="wrap-anywhere">{t('shop.orders.forWhom', { name: customer.name })}</span>
          <TextLink
            href="/app/orders/new"
            className="inline-flex min-h-control items-center text-sm"
          >
            {t('shop.orders.changeWho')}
          </TextLink>
        </p>
        <NewOrderForm
          business={found.business}
          contactId={customer.id}
          branchId={customer.branchId}
          currency={setting.currency}
          goods={goods}
          zones={found.zones}
          handHint={handHint(found.access, setting.handLimit, t)}
        />
      </div>
    );
  return (
    <div className="grid max-w-xl gap-6">
      <Head title={t('shop.orders.make')} back={back} />
      <h2 className="text-lg">{t('shop.orders.whoTitle')}</h2>
      <form role="search" action="/app/orders/new" className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <TextField
            name="q"
            label={t('shop.orders.whoSearch')}
            defaultValue={q}
            maxLength={200}
            autoComplete="off"
          />
        </div>
        <Button type="submit">{t('shop.find')}</Button>
      </form>
      {people.length > 0 ? (
        <ul className="divide-y divide-border border-y border-border">
          {people.map(({ id, name }) => (
            <li key={id}>
              <NextLink
                href={'/app/orders/new?customer=' + id}
                className="flex min-h-14 items-center gap-3 py-2 hover:text-accent"
              >
                <span className="min-w-0 grow font-medium wrap-anywhere">{name}</span>
                <ChevronLeft aria-hidden className="size-4 shrink-0 text-muted ltr:-scale-x-100" />
              </NextLink>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-secondary">{t('shop.orders.whoNone')}</p>
      )}
      {found.add && (
        <div>
          <ButtonLink href="/app/customers/new">{t('shop.orders.newCustomer')}</ButtonLink>
        </div>
      )}
    </div>
  );
}
