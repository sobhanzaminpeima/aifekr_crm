'use client';

import { useState } from 'react';
import { useShopT } from '@/components/shell/shop-texts';
import { BulkBar, type BulkAction } from '@/components/lists/bulk-bar';
import { Badge } from '@/components/ui/badge';
import { TextLink } from '@/components/ui/button';
import { RadioGroup } from '@/components/ui/choice';
import { Form, SubmitButton } from '@/components/ui/form';
import { Dialog } from '@/components/ui/overlay';
import { Table } from '@/components/ui/table';
import { SelectField, TextField } from '@/components/ui/text-field';
import { changePrices, changeProducts } from './actions';
import { isProductStatus, StatusBadge } from './status';

type Option = { value: string; label: string };
type Row = {
  id: string;
  name: string;
  status: string;
  category: string | null;
  price: string;
  stock: string;
  isLow: boolean;
  missing: string | null;
};
type ProductTableProps = {
  business: string;
  rows: Row[];
  may: { edit: boolean; price: boolean };
  categories: Option[];
  taxes: Option[];
};

/** The list of the goods. Chosen ones change together. */
export function ProductTable({ business, rows, may, categories, taxes }: ProductTableProps) {
  const t = useShopT();
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [ask, setAsk] = useState<'price' | 'category' | 'tax'>();
  const ids = [...chosen];
  const done = () => {
    setAsk(undefined);
    setChosen(new Set());
  };
  type Change = Parameters<typeof changeProducts>[1]['change'];
  const change = async (what: Change) => {
    const problem = await changeProducts(business, { ids, change: what });
    if (!problem) done();
    return problem;
  };
  const statusOf = new Set(rows.filter(({ id }) => chosen.has(id)).map(({ status }) => status));
  const actions: BulkAction[] = [
    ...(may.price ? [{ label: t('shop.bulk.price'), onSelect: async () => setAsk('price') }] : []),
    ...(categories.length
      ? [{ label: t('shop.bulk.category'), onSelect: async () => setAsk('category') }]
      : []),
    ...(may.price && taxes.length
      ? [{ label: t('shop.bulk.tax'), onSelect: async () => setAsk('tax') }]
      : []),
    ...(['active', 'draft', 'archived'] as const)
      .filter((status) => !statusOf.has(status) || statusOf.size > 1)
      .map((status) => ({
        label: t(`shop.bulk.${status}`),
        onSelect: () => change({ what: 'status', status }),
      })),
  ];
  return (
    <div className="grid min-w-0 gap-3">
      <Table
        caption={t('shop.products')}
        rows={rows}
        rowKey={({ id }) => id}
        choice={
          may.edit
            ? {
                header: t('shop.choose'),
                label: ({ name }) => t('shop.chooseOne', { name }),
                isOn: ({ id }) => chosen.has(id),
                onToggle: ({ id }) =>
                  setChosen((now) => {
                    const next = new Set(now);
                    if (!next.delete(id)) next.add(id);
                    return next;
                  }),
              }
            : undefined
        }
        columns={[
          {
            key: 'name',
            header: t('shop.name'),
            cell: ({ id, name }) => (
              <TextLink
                href={'/app/products/' + id}
                className="-my-2 inline-flex min-h-control items-center py-2 wrap-anywhere @xl:my-0 @xl:min-h-8 @xl:py-0"
              >
                {name}
              </TextLink>
            ),
          },
          {
            key: 'category',
            header: t('shop.category'),
            wideOnly: true,
            cell: ({ category }) => category,
          },
          {
            key: 'state',
            header: t('shop.state'),
            cell: ({ status }) =>
              isProductStatus(status) && (
                <StatusBadge status={status}>{t(`shop.status.${status}`)}</StatusBadge>
              ),
          },
          {
            key: 'stock',
            header: t('shop.stock'),
            numeric: true,
            cell: ({ stock, isLow, missing }) => (
              <span className="inline-grid justify-items-end gap-0.5">
                {isLow ? <Badge tone="warning">{stock}</Badge> : <span>{stock}</span>}
                {missing && <span className="text-xs text-secondary">{missing}</span>}
              </span>
            ),
          },
          {
            key: 'price',
            header: t('shop.price'),
            numeric: true,
            cell: ({ price }) => price,
          },
        ]}
      />
      <BulkBar count={chosen.size} onClear={() => setChosen(new Set())} actions={actions} />
      <Dialog
        title={t(`shop.bulk.${ask ?? 'price'}`)}
        description={t('shop.bulk.count', { count: chosen.size })}
        open={ask !== undefined}
        onOpenChange={(open) => !open && setAsk(undefined)}
      >
        {ask === 'price' && (
          <Form action={changePrices.bind(null, business)} onDone={done}>
            {ids.map((id) => (
              <input key={id} type="hidden" name="id" value={id} />
            ))}
            <RadioGroup
              name="way"
              required
              label={t('shop.bulk.way')}
              defaultValue="up"
              options={[
                { value: 'up', label: t('shop.bulk.up') },
                { value: 'down', label: t('shop.bulk.down') },
              ]}
            />
            <TextField
              name="percent"
              kind="amount"
              unit={t('shop.percent')}
              label={t('shop.bulk.percent')}
              hint={t('shop.bulk.percentHint')}
              required
            />
            <div>
              <SubmitButton>{t('shop.bulk.price')}</SubmitButton>
            </div>
          </Form>
        )}
        {(ask === 'category' || ask === 'tax') && (
          <Form
            key={ask}
            action={async (data) => {
              const id = String(data.get('to') ?? '') || null;
              const message = await change(
                ask === 'category'
                  ? { what: 'category', categoryId: id }
                  : { what: 'tax', taxRateId: id },
              );
              return message ? { message } : {};
            }}
          >
            <SelectField
              name="to"
              label={t(ask === 'category' ? 'shop.category' : 'shop.tax')}
              options={[
                { value: '', label: t(ask === 'category' ? 'shop.noCategory' : 'shop.noTax') },
                ...(ask === 'category' ? categories : taxes),
              ]}
            />
            <div>
              <SubmitButton>{t(`shop.bulk.${ask}`)}</SubmitButton>
            </div>
          </Form>
        )}
      </Dialog>
    </div>
  );
}
