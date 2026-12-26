'use client';

import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useInvoiceT } from '@/components/shell/invoice-texts';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { SelectField, TextField } from '@/components/ui/text-field';
import { useAct } from '@/components/ui/use-act';
import { MoneyText } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';
import type { BillGoods } from '@/lib/invoices/goods';
import { formatAmount, parseMoney, type CurrencyCode } from '@/lib/money';
import { localDigits } from '@/lib/text/digits';
import { MAX_LINES, percentIn, sumOf, type LineTexts } from './sum';

export type LinesFieldProps = {
  currency: CurrencyCode;
  initial: {
    lines: LineTexts[];
    kind: '' | 'percent' | 'amount';
    value: string;
    shipping: string;
  };
  /** Only for somebody who may see the goods of the shop. */
  find?: (q: string) => Promise<BillGoods[]>;
};
type Row = LineTexts & { key: number };
const NEW: LineTexts = {
  title: '',
  variantId: '',
  unit: '',
  quantity: '',
  price: '',
  tax: '',
  inside: false,
};

/** The lines of a paper and what they cost. The server reads the same fields and counts again. */
export function LinesField({ currency, initial, find }: LinesFieldProps) {
  const t = useInvoiceT();
  const ui = useT();
  const [rows, setRows] = useState<Row[]>(() =>
    (initial.lines.length ? initial.lines : [{ ...NEW, quantity: localDigits(1, ui.locale) }]).map(
      (one, key) => ({ ...one, key }),
    ),
  );
  const [next, setNext] = useState(rows.length);
  const [kind, setKind] = useState(initial.kind);
  const [value, setValue] = useState(initial.value);
  const [shipping, setShipping] = useState(initial.shipping);
  const [search, setSearch] = useState('');
  const [goods, setGoods] = useState<BillGoods[] | null>(null);
  const { act, busy, problem } = useAct();
  const empty = { ...NEW, quantity: localDigits(1, ui.locale) };
  const unit = currency === 'IRR' ? ui('ui.amount.unit') : currency;
  const isFull = rows.length >= MAX_LINES;

  const change = (key: number, more: Partial<LineTexts>) =>
    setRows((all) => all.map((one) => (one.key === key ? { ...one, ...more } : one)));
  const add = (line: LineTexts) => {
    if (isFull) return;
    // A row that nobody has begun gives its place away.
    setRows((all) => [
      ...all.filter((one) => !line.title || one.title || one.price),
      { ...line, key: next },
    ]);
    setNext(next + 1);
  };
  const look = () =>
    act(async () => {
      if (find) setGoods(await find(search));
    });
  const tidy = (text: string) => {
    const read = parseMoney(text, currency);
    return read.ok ? formatAmount(read.money, ui.locale) : text;
  };
  const sum = sumOf(rows, { kind, value, shipping }, currency);
  const money = (amount: bigint) => <MoneyText value={{ amount, currency }} t={ui} />;

  return (
    <div className="grid min-w-0 gap-6">
      <ol className="divide-y divide-border border-y border-border">
        {rows.map((row, index) => {
          const field = (name: keyof LineTexts) => ({
            value: row[name] as string,
            onChange: ({ target }: { target: { value: string } }) =>
              change(row.key, { [name]: target.value }),
            autoComplete: 'off',
          });
          return (
            <li key={row.key} className="grid gap-3 py-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-medium text-secondary">
                  {t('invoice.form.line', { count: index + 1 })}
                </h3>
                {rows.length > 1 && (
                  <IconButton
                    label={t('invoice.form.removeLine', { count: index + 1 })}
                    icon={<X aria-hidden />}
                    onClick={() => setRows((all) => all.filter((one) => one.key !== row.key))}
                  />
                )}
              </div>
              <input type="hidden" name={`variant-${index}`} value={row.variantId} />
              <input type="hidden" name={`inside-${index}`} value={row.inside ? 'yes' : ''} />
              <TextField
                name={`title-${index}`}
                label={t('invoice.form.what')}
                maxLength={300}
                required
                {...field('title')}
              />
              <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-[1fr_1fr_2fr_1fr]">
                <TextField
                  name={`quantity-${index}`}
                  kind="number"
                  label={t('invoice.form.count')}
                  required
                  {...field('quantity')}
                />
                <TextField
                  name={`unit-${index}`}
                  label={t('invoice.form.unit')}
                  maxLength={30}
                  {...field('unit')}
                />
                <TextField
                  name={`price-${index}`}
                  kind="amount"
                  unit={unit}
                  label={t('invoice.form.price')}
                  required
                  {...field('price')}
                  onBlur={() => change(row.key, { price: tidy(row.price) })}
                />
                <TextField
                  name={`tax-${index}`}
                  kind="amount"
                  unit={t('invoice.form.percent')}
                  label={t(row.inside ? 'invoice.taxInside' : 'invoice.form.tax')}
                  {...field('tax')}
                />
              </div>
            </li>
          );
        })}
      </ol>
      <div className="grid gap-4">
        <div>
          <Button onClick={() => add(empty)} disabled={isFull}>
            <Plus aria-hidden />
            {t('invoice.form.addLine')}
          </Button>
        </div>
        {find && (
          <div className="grid gap-3">
            <div className="flex max-w-xl items-end gap-2">
              <div className="min-w-0 flex-1">
                <TextField
                  name="goodsSearch"
                  label={t('invoice.form.product')}
                  value={search}
                  onChange={({ target }) => setSearch(target.value)}
                  // Enter looks for goods here; it does not send the whole form.
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                    event.preventDefault();
                    look();
                  }}
                  autoComplete="off"
                />
              </div>
              <Button busy={busy} onClick={look}>
                {t('invoice.form.find')}
              </Button>
            </div>
            <div role="status" className="empty:hidden">
              {goods?.length === 0 && (
                <p className="text-secondary">{t('invoice.form.productNone')}</p>
              )}
            </div>
            {goods && goods.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {goods.map((one) => (
                  <li key={one.variantId}>
                    <Button
                      onClick={() =>
                        add({
                          title: one.title,
                          variantId: one.variantId,
                          unit: '',
                          quantity: empty.quantity,
                          price: formatAmount({ amount: one.price, currency }, ui.locale),
                          tax: percentIn(one.taxRate, ui.locale),
                          inside: one.taxIncluded,
                        })
                      }
                    >
                      <Plus aria-hidden />
                      <span className="wrap-anywhere">{one.title}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <p role="alert" className="text-sm text-danger empty:hidden">
              {problem}
            </p>
          </div>
        )}
      </div>
      <div className="grid max-w-xl gap-5 sm:grid-cols-2">
        <SelectField
          name="handKind"
          label={t('invoice.form.discount')}
          value={kind}
          onChange={({ target }) => {
            setKind(target.value as typeof kind);
            setValue('');
          }}
          options={[
            { value: '', label: t('invoice.form.noDiscount') },
            { value: 'percent', label: t('invoice.form.byPercent') },
            { value: 'amount', label: t('invoice.form.byAmount') },
          ]}
        />
        {kind && (
          <TextField
            name="handValue"
            kind="amount"
            unit={kind === 'percent' ? t('invoice.form.percent') : unit}
            label={t('invoice.form.discountValue')}
            value={value}
            onChange={({ target }) => setValue(target.value)}
            autoComplete="off"
            required
          />
        )}
        <div className="sm:col-span-2">
          <TextField
            name="shipping"
            kind="amount"
            unit={unit}
            label={t('invoice.form.shipping')}
            value={shipping}
            onChange={({ target }) => setShipping(target.value)}
            onBlur={() => setShipping(tidy(shipping))}
            autoComplete="off"
          />
        </div>
      </div>
      {/* Not a live region: it changes with every key. */}
      <dl className="grid max-w-xl gap-2">
        {(
          [
            ['subtotal', sum?.subtotal],
            ['discount', sum && sum.discount > 0n ? -sum.discount : undefined],
            ['tax', sum && sum.taxAdded > 0n ? sum.taxAdded : undefined],
            ['shipping', sum && sum.shipping > 0n ? sum.shipping : undefined],
          ] as const
        ).map(
          ([name, amount]) =>
            amount !== undefined && (
              <div key={name} className="flex justify-between gap-4">
                <dt>{t(`invoice.${name}`)}</dt>
                <dd>{money(amount)}</dd>
              </div>
            ),
        )}
        {sum && (
          <div className="flex justify-between gap-4 border-t border-field-border pt-2 text-md font-bold">
            <dt>{t('invoice.pay')}</dt>
            <dd>{money(sum.total)}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}
