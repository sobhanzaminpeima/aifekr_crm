import { notFound } from 'next/navigation';
import { Section } from '@/components/ui/card';
import { Form, SubmitButton } from '@/components/ui/form';
import { SelectField, TextField } from '@/components/ui/text-field';
import { authorize } from '@/lib/access';
import { isForPilot } from '@/lib/developer';
import { getT } from '@/lib/i18n/server';
import { categories } from '@/lib/shop/catalog';
import { formatNumber } from '@/lib/text/digits';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { changeCategory } from '../actions';
import { Head } from '../parts';

export default async function Categories({
  searchParams,
}: {
  searchParams: Promise<{ done?: string }>;
}) {
  if (!isForPilot()) notFound();
  const { why, found } = await look(async (scope) => {
    await authorize(scope, 'product.edit');
    return { business: scope.businessId, all: await categories(scope) };
  });
  if (why) return <Blocked why={why} />;
  const t = await getT();
  const { business, all } = found;
  const tops = all.filter(({ parentId }) => parentId === null);
  const fields = (one?: (typeof all)[number]) => (
    <>
      {one && (
        <>
          <input type="hidden" name="id" value={one.id} />
          <input type="hidden" name="version" value={one.version} />
        </>
      )}
      <TextField
        name="name"
        label={t('shop.categoryName')}
        defaultValue={one?.name}
        required
        maxLength={60}
        autoComplete="off"
      />
      <SelectField
        name="parentId"
        label={t('shop.categoryUnder')}
        defaultValue={one?.parentId ?? ''}
        options={[
          { value: '', label: t('shop.categoryTop') },
          ...tops
            .filter(({ id }) => id !== one?.id)
            .map(({ id, name }) => ({ value: id, label: name })),
        ]}
      />
      <TextField
        name="position"
        kind="number"
        label={t('shop.position')}
        hint={t('shop.positionHint')}
        defaultValue={formatNumber(one?.position ?? 0, t.locale)}
      />
    </>
  );
  const row = (one: (typeof all)[number]) => (
    <details key={one.id + one.version} className="py-1">
      <summary className="flex min-h-control cursor-pointer items-center wrap-anywhere">
        {one.name}
      </summary>
      <div className="grid gap-3 pt-2 pb-5">
        <Form action={changeCategory.bind(null, business, 'save')}>
          {fields(one)}
          <div>
            <SubmitButton variant="secondary">{t('ui.save')}</SubmitButton>
          </div>
        </Form>
        <Form action={changeCategory.bind(null, business, 'remove')} className="gap-2">
          <input type="hidden" name="id" value={one.id} />
          <input type="hidden" name="version" value={one.version} />
          <div>
            <SubmitButton variant="quiet">{t('shop.remove')}</SubmitButton>
          </div>
        </Form>
      </div>
    </details>
  );
  return (
    <div className="grid max-w-xl gap-8">
      <Head
        title={t('shop.categories')}
        back={{ href: '/app/products', label: t('shop.products') }}
        done={(await searchParams).done === 'saved' ? t('shop.saved') : null}
      />
      <p className="-mt-5 text-sm text-secondary">{t('shop.categoriesText')}</p>
      {tops.length > 0 && (
        <ul className="divide-y divide-border border-y border-border">
          {tops.map((top) => {
            const below = all.filter(({ parentId }) => parentId === top.id);
            return (
              <li key={top.id}>
                {row(top)}
                {below.length > 0 && (
                  <ul className="mb-2 border-s-2 border-border ps-4">
                    {below.map((one) => (
                      <li key={one.id}>{row(one)}</li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Section title={t('shop.categoryAdd')}>
        <Form key={all.length} action={changeCategory.bind(null, business, 'save')}>
          {fields()}
          <div>
            <SubmitButton>{t('shop.categoryAdd')}</SubmitButton>
          </div>
        </Form>
      </Section>
    </div>
  );
}
