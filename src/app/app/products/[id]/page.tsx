import { notFound } from 'next/navigation';
import { z } from 'zod';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/choice';
import { Form, SubmitButton } from '@/components/ui/form';
import { MoneyField } from '@/components/ui/money-field';
import { Table } from '@/components/ui/table';
import { TextField } from '@/components/ui/text-field';
import { DateText, Ltr, MoneyText, NumberText } from '@/components/ui/values';
import { allows } from '@/lib/access';
import { modulesOn } from '@/lib/business/modules';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { categories, productById, taxRates } from '@/lib/shop/catalog';
import { gridOf } from '@/lib/shop/grid';
import { MAX_IMAGES } from '@/lib/shop/images';
import { movements, type MovementKind } from '@/lib/shop/stock';
import { zoneFor } from '../../deals/work';
import { Blocked } from '../../settings/blocked';
import { look } from '../../settings/work';
import { saveProduct } from '../actions';
import { dropImage } from '../images/actions';
import { Pictures } from '../images/upload';
import { AboutFields, Head, OptionFields } from '../parts';
import { isProductStatus, StatusBadge } from '../status';
import { ProductGrid } from './grid';

const summary = 'flex min-h-control cursor-pointer items-center font-medium text-accent';

export default async function ProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string; edit?: string }>;
}) {
  if (!isForPilot()) notFound();
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const { done, edit: chosen } = await searchParams;
  const { why, found } = await look(async (scope, { access }) => {
    try {
      return {
        business: scope.businessId,
        product: await productById(scope, id),
        zone: await zoneFor(scope),
        categories: await categories(scope),
        taxes: await taxRates(scope),
        branches: allows(access, 'stock.view') && (await modulesOn(scope)).has('branches'),
        moves: allows(access, 'stock.view') ? await movements(scope, id) : null,
        edit: allows(access, 'product.edit'),
        price: allows(access, 'price.change'),
        count: allows(access, 'stock.edit'),
      };
    } catch (error) {
      if (error instanceof AppError && error.code === 'not_found') return null;
      throw error;
    }
  });
  if (why) return <Blocked why={why} />;
  if (!found) notFound();
  const t = await getT();
  const { product, business, edit, price, count, moves } = found;
  const { currency, variants, options, images } = product;
  const money = (amount: bigint | null) =>
    amount === null ? null : <MoneyText value={{ amount, currency }} t={t} />;
  const titleOf = (values: readonly string[]) => values.join('، ') || product.name;
  const held = variants.reduce((sum, one) => sum + one.held, 0);
  // Global price editors change the base. Other readers see the price actually charged here.
  const grid = gridOf(
    price
      ? product
      : { ...product, variants: variants.map((v) => ({ ...v, price: v.override ?? v.price })) },
    ({ onHand }) => onHand,
  );
  const showsStock = product.trackStock;
  const one = edit && variants.find((variant) => variant.id === chosen);
  const revision = (
    <>
      <input type="hidden" name="id" value={product.id} />
      <input type="hidden" name="version" value={product.version} />
    </>
  );
  const page = '/app/products/' + product.id;
  return (
    <div className="grid min-w-0 max-w-4xl gap-8">
      <Head
        title={product.name}
        back={{ href: '/app/products', label: t('shop.products') }}
        done={
          done === 'added' && showsStock
            ? t('shop.added')
            : done === 'added' || done === 'saved'
              ? t('shop.saved')
              : null
        }
      >
        {found.branches && (
          <ButtonLink href={page + '/branches'}>{t('shop.branches.title')}</ButtonLink>
        )}
        <ButtonLink href={'/app/products/labels?product=' + product.id}>
          {t('shop.labels.title')}
        </ButtonLink>
      </Head>
      <p className="-mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-secondary">
        {isProductStatus(product.status) && (
          <StatusBadge status={product.status}>{t(`shop.status.${product.status}`)}</StatusBadge>
        )}
        {product.category && <span>{product.category.name}</span>}
        {product.taxRate && <span>{product.taxRate.name}</span>}
        {!showsStock && <span>{t('shop.notCounted')}</span>}
      </p>
      {product.description && (
        <p className="max-w-prose whitespace-pre-line wrap-anywhere">{product.description}</p>
      )}
      <Section title={showsStock ? t('shop.grid') : t('shop.price')}>
        {showsStock && (
          <div className="grid gap-1 text-sm text-secondary">
            <p>
              {product.branch.name} · {t('shop.gridHint')}
              {price && variants.some((v) => v.override !== null) && (
                <> · {t('shop.branches.base')}</>
              )}
            </p>
            {held > 0 && <p>{t('shop.heldNow', { count: held })}</p>}
          </div>
        )}
        <ProductGrid
          branchId={product.branch.id}
          business={business}
          productId={product.id}
          {...grid}
          readOnly={!count && !price}
          fields={
            // Whoever may change nothing still reads both.
            count || price
              ? [
                  ...(showsStock && count ? (['stock'] as const) : []),
                  ...(price ? (['price'] as const) : []),
                ]
              : [...(showsStock ? (['stock'] as const) : []), 'price']
          }
        />
      </Section>
      {one && (
        <section
          id="edit"
          className="grid max-w-xl scroll-mt-20 gap-4 rounded-lg border border-field-border p-4"
        >
          <h2 className="text-lg wrap-anywhere">
            {t('shop.editOne', { name: titleOf(one.values) })}
          </h2>
          <Form key={one.id} action={saveProduct.bind(null, business, 'variant')}>
            {revision}
            <input type="hidden" name="variantId" value={one.id} />
            <TextField
              name="sku"
              kind="code"
              label={t('shop.sku')}
              defaultValue={one.sku}
              required
              maxLength={40}
              autoComplete="off"
            />
            <TextField
              name="barcode"
              kind="code"
              label={t('shop.barcode')}
              hint={t('shop.barcodeHint')}
              defaultValue={one.barcode ?? ''}
              maxLength={40}
              autoComplete="off"
            />
            {price && (
              <>
                <MoneyField
                  name="price"
                  label={t('shop.price')}
                  currency={currency}
                  defaultValue={{ amount: one.price, currency }}
                  required
                />
                <MoneyField
                  name="compareAt"
                  label={t('shop.compareAt')}
                  hint={t('shop.compareAtHint')}
                  currency={currency}
                  defaultValue={one.compareAt ? { amount: one.compareAt, currency } : undefined}
                />
                {moves && (
                  <MoneyField
                    name="cost"
                    label={t('shop.cost')}
                    hint={t('shop.costHint')}
                    currency={currency}
                    defaultValue={one.cost === null ? undefined : { amount: one.cost, currency }}
                  />
                )}
              </>
            )}
            <Checkbox
              name="enabled"
              value="yes"
              label={t('shop.enabled')}
              defaultChecked={one.enabled}
            />
            <div className="flex flex-wrap gap-3">
              <SubmitButton>{t('ui.save')}</SubmitButton>
              <ButtonLink href={page}>{t('ui.cancel')}</ButtonLink>
            </div>
          </Form>
        </section>
      )}
      <Section title={t('shop.codes')}>
        <Table
          caption={t('shop.codes')}
          rows={variants}
          rowKey={(variant) => variant.id}
          columns={[
            {
              key: 'variant',
              header: t('shop.variant'),
              cell: ({ id: variantId, values, enabled }) => (
                <span className="inline-flex flex-wrap items-center gap-x-3">
                  {edit ? (
                    <TextLink
                      href={`${page}?edit=${variantId}#edit`}
                      className="-my-2 inline-flex min-h-control items-center py-2 wrap-anywhere @xl:my-0 @xl:min-h-8 @xl:py-0"
                    >
                      {titleOf(values)}
                    </TextLink>
                  ) : (
                    titleOf(values)
                  )}
                  {!enabled && (
                    <span className="text-xs text-secondary">{t('shop.switchedOff')}</span>
                  )}
                </span>
              ),
            },
            { key: 'sku', header: t('shop.sku'), cell: ({ sku }) => <Ltr>{sku}</Ltr> },
            {
              key: 'barcode',
              header: t('shop.barcode'),
              cell: ({ barcode }) => barcode && <Ltr>{barcode}</Ltr>,
            },
            {
              key: 'compareAt',
              header: t('shop.compareAt'),
              numeric: true,
              wideOnly: true,
              cell: ({ compareAt }) => money(compareAt),
            },
            ...(moves
              ? [
                  {
                    key: 'cost',
                    header: t('shop.averageCost'),
                    numeric: true,
                    cell: (variant: (typeof variants)[number]) =>
                      // Nobody has said what it cost. That is not the same as for nothing.
                      money(variant.averageCost || variant.cost),
                  },
                ]
              : []),
          ]}
        />
      </Section>
      <Section title={t('shop.images')}>
        {images.length > 0 && (
          <ul className="grid max-w-xl divide-y divide-border border-y border-border">
            {images.map((image) => (
              <li key={image.id} className="flex flex-wrap items-center gap-3 py-2">
                {image.status === 'clean' && (
                  // eslint-disable-next-line @next/next/no-img-element -- private, behind the sign-in
                  <img
                    src={`/app/products/images?business=${business}&id=${image.id}`}
                    alt=""
                    width={56}
                    height={56}
                    className="size-14 rounded-md object-cover"
                  />
                )}
                <span className="min-w-0 grow text-sm wrap-anywhere">
                  <bdi>{image.name}</bdi>
                  <span className="block text-secondary">
                    {t(
                      `shop.imageState.${z
                        .enum(['uploading', 'locked', 'blocked', 'clean'])
                        .parse(image.status)}`,
                    )}
                  </span>
                </span>
                {edit && (
                  <Form action={dropImage.bind(null, business)} className="gap-0">
                    <input type="hidden" name="id" value={image.id} />
                    <SubmitButton variant="quiet">
                      {t('shop.imageRemove')}
                      <span className="sr-only">
                        {t('shop.imageRemoveOne', { name: image.name })}
                      </span>
                    </SubmitButton>
                  </Form>
                )}
              </li>
            ))}
          </ul>
        )}
        {images.some(({ status }) => status === 'locked') && (
          <p className="max-w-prose text-sm text-secondary">{t('shop.imagesLocked')}</p>
        )}
        {edit && images.length < MAX_IMAGES && (
          <div className="max-w-xl">
            <Pictures
              key={images.length}
              business={business}
              productId={product.id}
              max={MAX_IMAGES - images.length}
            />
          </div>
        )}
      </Section>
      {edit && (
        <div className="grid max-w-xl">
          <details key={'about' + product.version} className="border-t border-border py-2">
            <summary className={summary}>{t('shop.about')}</summary>
            <Form action={saveProduct.bind(null, business, 'about')} className="py-4">
              {revision}
              <AboutFields
                t={t}
                product={product}
                categories={found.categories}
                taxes={found.taxes}
              />
              <div>
                <SubmitButton>{t('ui.save')}</SubmitButton>
              </div>
            </Form>
          </details>
          <details key={'options' + product.version} className="border-y border-border py-2">
            <summary className={summary}>{t('shop.variantsTitle')}</summary>
            <Form action={saveProduct.bind(null, business, 'options')} className="py-4">
              {revision}
              <p className="text-sm text-secondary">{t('shop.optionsWarn')}</p>
              <OptionFields t={t} options={options} />
              <div>
                <SubmitButton>{t('ui.save')}</SubmitButton>
              </div>
            </Form>
          </details>
        </div>
      )}
      {moves && showsStock && (
        <Section title={t('shop.movements')}>
          {moves.length ? (
            <Table
              caption={t('shop.movements')}
              rows={moves}
              rowKey={(move) => move.id}
              columns={[
                {
                  key: 'what',
                  header: t('shop.variant'),
                  cell: ({ variant }) => titleOf(variant.values),
                },
                {
                  key: 'branch',
                  header: t('shop.branch'),
                  cell: ({ warehouse }) => warehouse.branch.name,
                },
                {
                  key: 'why',
                  header: t('shop.why'),
                  cell: ({ kind, order, note }) => (
                    <>
                      {t(`shop.movementKind.${kind as MovementKind}`)}
                      {order && (
                        <>
                          {' · '}
                          <TextLink href={'/app/orders/' + order.id}>
                            {t('shop.ofOrder', { number: order.number })}
                          </TextLink>
                        </>
                      )}
                      {note && <span className="wrap-anywhere"> · {note}</span>}
                    </>
                  ),
                },
                {
                  key: 'change',
                  header: t('shop.change'),
                  numeric: true,
                  cell: ({ quantity }) => (
                    <span className={quantity < 0 ? 'text-danger' : 'text-success'}>
                      <NumberText value={quantity} t={t} />
                    </span>
                  ),
                },
                {
                  key: 'after',
                  header: t('shop.after'),
                  numeric: true,
                  cell: ({ onHand }) => <NumberText value={onHand} t={t} />,
                },
                {
                  key: 'when',
                  header: t('shop.when'),
                  cell: ({ createdAt }) => (
                    <DateText value={createdAt} zone={found.zone} t={t} withTime />
                  ),
                },
              ]}
            />
          ) : (
            <p className="text-secondary">{t('shop.noneYet')}</p>
          )}
        </Section>
      )}
    </div>
  );
}
