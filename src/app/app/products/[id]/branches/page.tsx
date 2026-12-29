import { notFound } from 'next/navigation';
import { z } from 'zod';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Section } from '@/components/ui/card';
import { Form, SubmitButton } from '@/components/ui/form';
import { MoneyField } from '@/components/ui/money-field';
import { SelectField, TextField } from '@/components/ui/text-field';
import { MoneyText } from '@/components/ui/values';
import { isForPilot } from '@/lib/developer';
import { AppError } from '@/lib/errors';
import { getT } from '@/lib/i18n/server';
import { inventory, titleOf } from '@/lib/shop/catalog';
import { transfers } from '@/lib/shop/transfers';
import { formatNumber } from '@/lib/text/digits';
import { Blocked } from '../../../settings/blocked';
import { look } from '../../../settings/work';
import { Head } from '../../parts';
import { changeBranch } from './actions';

const summary = 'flex min-h-control cursor-pointer items-center font-medium text-accent';
const inline = 'grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]';

export default async function Branches({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ branch?: string }>;
}) {
  if (!isForPilot()) notFound();
  const id = z.uuid().safeParse((await params).id).data;
  const parsed = z
    .uuid()
    .optional()
    .safeParse((await searchParams).branch);
  if (!id || !parsed.success) notFound();
  const { why, found } = await look(async (scope) => {
    try {
      const stock = await inventory(scope, id, parsed.data);
      const rows = await transfers(scope, stock.branch.id, id);
      return { business: scope.businessId, stock, rows };
    } catch (error) {
      if (error instanceof AppError && error.code === 'not_found') return null;
      throw error;
    }
  });
  if (why) return <Blocked why={why} />;
  if (!found) notFound();
  const t = await getT();
  const { business, stock, rows } = found;
  const { branch, branches, variants, currency } = stock;
  const choices = branches.map((one) => ({ value: one.id, label: one.name }));
  const action = (step: Parameters<typeof changeBranch>[1]) =>
    changeBranch.bind(null, business, step);
  const input = (name: string, value: string | number) => (
    <input type="hidden" name={name} value={value} />
  );
  const branchField = input('branchId', branch.id);
  const money = (amount: bigint) => <MoneyText value={{ amount, currency }} t={t} />;
  const product = '/app/products/' + id;
  return (
    <div className="grid min-w-0 max-w-3xl gap-7">
      <Head title={t('shop.branches.title')} back={{ href: product, label: stock.name }} />
      <form action={product + '/branches'} className={inline}>
        <SelectField
          label={t('shop.branch')}
          name="branch"
          required
          defaultValue={branch.id}
          options={choices}
        />
        <Button type="submit">{t('shop.branches.show')}</Button>
      </form>
      <Section title={stock.name + ' · ' + branch.name}>
        {!variants.length && <p className="text-secondary">{t('shop.branches.none')}</p>}
        <ul className="divide-y divide-border">
          {variants.map((v) => {
            const priceFields = (
              <>
                {branchField}
                {input('variantId', v.id)}
                {input('version', v.priceVersion)}
              </>
            );
            return (
              <li key={branch.id + v.id} className="grid min-w-0 gap-2 py-4">
                <div className="flex flex-wrap justify-between gap-2">
                  <h3 className="font-medium wrap-anywhere">{titleOf(stock.name, v.values)}</h3>
                  <bdi dir="ltr" className="text-sm text-secondary">
                    {v.sku}
                  </bdi>
                </div>
                {stock.tracked && (
                  <p className="text-sm tabular-nums">
                    {t('shop.branches.levels', { onHand: v.onHand, held: v.held, free: v.free })}
                  </p>
                )}
                <p>
                  {t(v.override === null ? 'shop.branches.base' : 'shop.branches.override')} ·{' '}
                  {money(v.override ?? v.price)}
                </p>
                {stock.edit && (
                  <details>
                    <summary className={summary}>{t('shop.branches.count')}</summary>
                    <Form action={action('count')} key={v.onHand}>
                      {branchField}
                      {input('nonce', crypto.randomUUID())}
                      {input('variantId', v.id)}
                      {input('seen', v.onHand)}
                      <div className={inline}>
                        <TextField
                          name="stock"
                          kind="number"
                          label={t('shop.branches.actual')}
                          required
                          defaultValue={formatNumber(v.onHand, t.locale)}
                        />
                        <SubmitButton>{t('shop.branches.saveCount')}</SubmitButton>
                      </div>
                    </Form>
                  </details>
                )}
                {stock.price && (
                  <details key={v.priceVersion}>
                    <summary className={summary}>{t('shop.branches.editPrice')}</summary>
                    <Form action={action('price')}>
                      {priceFields}
                      <MoneyField
                        name="price"
                        currency={currency}
                        required
                        label={t('shop.branches.override')}
                        defaultValue={{ amount: v.override ?? v.price, currency }}
                      />
                      <div>
                        <SubmitButton>{t('shop.branches.savePrice')}</SubmitButton>
                      </div>
                    </Form>
                    {v.override !== null && (
                      <Form action={action('reset')}>
                        {priceFields}
                        <div>
                          <SubmitButton variant="quiet">
                            {t('shop.branches.reset')} · {money(v.price)}
                          </SubmitButton>
                        </div>
                      </Form>
                    )}
                  </details>
                )}
              </li>
            );
          })}
        </ul>
      </Section>
      {stock.edit && choices.length > 1 && variants.length > 0 && (
        <Section title={t('shop.branches.request')}>
          <p className="text-sm text-secondary">{t('shop.branches.hint', { name: branch.name })}</p>
          <Form key={branch.id + rows.length} action={action('ask')}>
            {branchField}
            {input('nonce', crypto.randomUUID())}
            <SelectField
              name="destination"
              label={t('shop.branches.destination')}
              options={choices.filter((opt) => opt.value !== branch.id)}
              required
            />
            <SelectField
              name="variantId"
              label={t('shop.variant')}
              required
              options={variants.map((v) => ({
                value: v.id,
                label: titleOf(stock.name, v.values) + ' · ' + v.sku,
              }))}
            />
            <div className={inline}>
              <TextField
                name="quantity"
                label={t('shop.branches.quantity')}
                kind="number"
                required
              />
              <SubmitButton>{t('shop.branches.ask')}</SubmitButton>
            </div>
          </Form>
        </Section>
      )}
      {(stock.tracked || rows.length > 0) && (
        <Section title={t('shop.branches.transfers')}>
          {!rows.length && <p className="text-secondary">{t('shop.branches.empty')}</p>}
          <ul className="divide-y divide-border">
            {rows.map((row) => {
              const revision = (
                <>
                  {input('id', row.id)}
                  {input('version', row.version)}
                </>
              );
              return (
                <li key={row.id} className="grid gap-3 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-medium wrap-anywhere">
                      {t('shop.branches.route', {
                        source: row.source,
                        destination: row.destination,
                      })}
                    </h3>
                    <Badge
                      tone={
                        row.state === 'asked'
                          ? 'waiting'
                          : row.state === 'received'
                            ? 'success'
                            : 'neutral'
                      }
                    >
                      {t(`shop.branches.${row.state}`)}
                    </Badge>
                  </div>
                  {row.lines.map((one) => (
                    <p key={one.id} className="wrap-anywhere">
                      {titleOf(one.variant.product.name, one.variant.values)} ·{' '}
                      {t('shop.branches.units', { count: one.quantity })}
                      {one.received !== null && (
                        <span
                          className={
                            one.received < one.quantity ? 'text-warning' : 'text-secondary'
                          }
                        >
                          {' '}
                          ·{' '}
                          {t('shop.branches.arrival', {
                            received: one.received,
                            missing: one.quantity - one.received,
                          })}
                        </span>
                      )}
                    </p>
                  ))}
                  {row.decide && (
                    <div className="flex flex-wrap gap-3">
                      <Form action={action('approve')}>
                        {revision}
                        <SubmitButton>{t('shop.branches.approve')}</SubmitButton>
                      </Form>
                      <Form action={action('refuse')}>
                        {revision}
                        <SubmitButton variant="quiet">{t('shop.branches.refuse')}</SubmitButton>
                      </Form>
                    </div>
                  )}
                  {row.receive && (
                    <Form action={action('receive')}>
                      {revision}
                      {row.lines.map((one) => (
                        <div key={one.id}>
                          {input('variantId', one.variantId)}
                          <TextField
                            name={'received-' + one.variantId}
                            kind="number"
                            required
                            label={t('shop.branches.arrived', {
                              name: titleOf(one.variant.product.name, one.variant.values),
                            })}
                          />
                        </div>
                      ))}
                      <p className="text-sm text-secondary">{t('shop.branches.final')}</p>
                      <div>
                        <SubmitButton>{t('shop.branches.receive')}</SubmitButton>
                      </div>
                    </Form>
                  )}
                </li>
              );
            })}
          </ul>
        </Section>
      )}
    </div>
  );
}
