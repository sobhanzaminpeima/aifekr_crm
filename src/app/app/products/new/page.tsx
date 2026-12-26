import { notFound } from 'next/navigation';
import { ButtonLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { Form, SubmitButton } from '@/components/ui/form';
import { MoneyField } from '@/components/ui/money-field';
import { TextField } from '@/components/ui/text-field';
import { authorize } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { categories, taxRates } from '@/lib/shop/catalog';
import { readSetting } from '@/lib/shop/setting';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { newProduct } from '../actions';
import { AboutFields, Head, OptionFields } from '../parts';

export default async function NewProduct() {
  if (!isForPilot()) notFound();
  const { why, found } = await look(async (scope) => {
    await authorize(scope, 'product.edit');
    await authorize(scope, 'price.change');
    return {
      business: scope.businessId,
      categories: await categories(scope),
      taxes: await taxRates(scope),
      currency: (await readSetting(scope)).currency,
    };
  });
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { currency } = found;
  return (
    <div className="grid max-w-xl gap-6">
      <Head title={t('shop.add')} back={{ href: '/app/products', label: t('shop.products') }} />
      <Form action={newProduct.bind(null, found.business)} className="gap-8">
        <div className="grid gap-5">
          <AboutFields t={t} categories={found.categories} taxes={found.taxes} />
        </div>
        <Section title={t('shop.price')}>
          <div className="grid gap-5">
            <MoneyField name="price" label={t('shop.price')} currency={currency} required />
            <MoneyField
              name="compareAt"
              label={t('shop.compareAt')}
              hint={t('shop.compareAtHint')}
              currency={currency}
            />
            <MoneyField
              name="cost"
              label={t('shop.cost')}
              hint={t('shop.costHint')}
              currency={currency}
            />
          </div>
        </Section>
        <Section title={t('shop.variantsTitle')} text={t('shop.variantsText')}>
          <div className="grid gap-5">
            <OptionFields t={t} />
          </div>
        </Section>
        <Section title={t('shop.codes')}>
          <div className="grid gap-5">
            <TextField
              name="sku"
              kind="code"
              label={t('shop.sku')}
              hint={t('shop.skuHint')}
              maxLength={40}
              autoComplete="off"
            />
            <TextField
              name="barcode"
              kind="code"
              label={t('shop.barcode')}
              hint={t('shop.barcodeHint')}
              maxLength={40}
              autoComplete="off"
            />
          </div>
        </Section>
        <div className="flex flex-wrap gap-3">
          <SubmitButton>{t('shop.add')}</SubmitButton>
          <ButtonLink href="/app/products">{t('ui.cancel')}</ButtonLink>
        </div>
      </Form>
    </div>
  );
}
