import { BackLink } from '@/components/ui/back-link';
import { SelectField, TextArea, TextField } from '@/components/ui/text-field';
import { Checkbox } from '@/components/ui/choice';
import type { Translate } from '@/lib/i18n/translate';
import { PRODUCT_STATUS } from './status';

/** The title of a page of the shop, with the way back and what was just done. */
export function Head({
  title,
  back,
  done,
  children,
}: {
  title: string;
  back?: { href: string; label: string };
  done?: string | null;
  children?: React.ReactNode;
}) {
  return (
    <>
      {back && (
        <div>
          <BackLink href={back.href}>{back.label}</BackLink>
        </div>
      )}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 text-xl wrap-anywhere">{title}</h1>
        {children && <div className="flex flex-wrap gap-2">{children}</div>}
      </header>
      {done && (
        <p role="status" className="rounded-md bg-success-soft px-4 py-3 text-sm text-success">
          {done}
        </p>
      )}
    </>
  );
}

type Choice = { id: string; name: string };
type Category = Choice & { parentId: string | null };
/** «پوشاک ‹ مانتو» in the order of the shop. */
export function categoryChoices(all: readonly Category[]) {
  const under = (parentId: string | null) => all.filter((one) => one.parentId === parentId);
  return under(null).flatMap((top) => [
    { value: top.id, label: top.name },
    ...under(top.id).map((one) => ({ value: one.id, label: `${top.name} ‹ ${one.name}` })),
  ]);
}

/** Name, description, category, tax and state: the same for a new product and an old one. */
export function AboutFields({
  t,
  product,
  categories,
  taxes,
}: {
  t: Translate;
  product?: {
    name: string;
    description: string;
    categoryId: string | null;
    taxRateId: string | null;
    trackStock: boolean;
    status: string;
  };
  categories: readonly Category[];
  taxes: readonly Choice[];
}) {
  return (
    <>
      <TextField
        name="name"
        label={t('shop.name')}
        hint={t('shop.nameHint')}
        defaultValue={product?.name}
        required
        maxLength={200}
        autoComplete="off"
      />
      <TextArea
        name="description"
        label={t('shop.description')}
        hint={t('shop.descriptionHint')}
        defaultValue={product?.description}
        rows={3}
        maxLength={2000}
      />
      {categories.length > 0 && (
        <SelectField
          name="categoryId"
          label={t('shop.category')}
          defaultValue={product?.categoryId ?? ''}
          options={[{ value: '', label: t('shop.noCategory') }, ...categoryChoices(categories)]}
        />
      )}
      {taxes.length > 0 && (
        <SelectField
          name="taxRateId"
          label={t('shop.tax')}
          defaultValue={product?.taxRateId ?? ''}
          options={[
            { value: '', label: t('shop.noTax') },
            ...taxes.map(({ id, name }) => ({ value: id, label: name })),
          ]}
        />
      )}
      <SelectField
        name="status"
        required
        label={t('shop.state')}
        hint={t('shop.stateHint')}
        defaultValue={product?.status ?? 'active'}
        options={PRODUCT_STATUS.map((value) => ({ value, label: t(`shop.status.${value}`) }))}
      />
      <Checkbox
        name="trackStock"
        value="yes"
        label={t('shop.trackStock')}
        hint={t('shop.trackStockHint')}
        defaultChecked={product?.trackStock ?? true}
      />
    </>
  );
}

/** Up to three options: «رنگ» with its values. */
export function OptionFields({
  t,
  options = [],
}: {
  t: Translate;
  options?: readonly { name: string; values: string[] }[];
}) {
  return [0, 1, 2].map((index) => (
    <fieldset key={index} className="grid gap-3 border-s-2 border-border ps-4">
      <legend className="sr-only">{t('shop.optionNumber', { count: index + 1 })}</legend>
      <TextField
        name={`option-${index}`}
        label={t('shop.optionNumber', { count: index + 1 })}
        placeholder={t(`shop.optionExample${index as 0 | 1 | 2}`)}
        defaultValue={options[index]?.name}
        maxLength={40}
        autoComplete="off"
      />
      <TextArea
        name={`values-${index}`}
        label={t('shop.optionValues')}
        hint={index === 0 ? t('shop.optionValuesHint') : undefined}
        defaultValue={options[index]?.values.join('، ')}
        rows={2}
      />
    </fieldset>
  ));
}
