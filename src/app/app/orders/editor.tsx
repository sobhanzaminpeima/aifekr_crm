'use client';

import { X } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { VariantGrid } from '@/components/products/variant-grid';
import { useShopT } from '@/components/shell/shop-texts';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { SelectField, TextField } from '@/components/ui/text-field';
import { useAct, type Answer } from '@/components/ui/use-act';
import { MoneyText } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';
import type { CurrencyCode } from '@/lib/money';
import { formatNumber, toLatinDigits } from '@/lib/text/digits';
import { findGoods, openGoods, sumOrder, type Goods, type OrderInput, type Sum } from './actions';

type Line = { variantId: string; title: string; quantity: number };
export type OrderEditorProps = {
  business: string;
  branchId: string;
  currency: CurrencyCode;
  goods: { id: string; name: string }[];
  zones: {
    id: string;
    name: string;
    places: string[];
    fee: bigint;
    freeFrom: bigint | null;
    days: number;
  }[];
  initial?: {
    route: string;
    lines: Line[];
    code: string;
    hand: OrderInput['hand'];
    shipping: string;
  };
  /** «تا ۱۰٪ بدون اجازه‌ی جداگانه»; without it this person may give nothing by hand. */
  handHint: string | null;
  /** The buttons at the end. They get what is chosen and the total that the person sees. */
  submits: { label: string; onSubmit: (input: OrderInput, total: bigint) => Answer }[];
};

const countIn = (text: string): number | null => {
  const plain = toLatinDigits(text).trim();
  const count = /^\d{1,3}$/.test(plain) ? Number(plain) : 0;
  return count >= 1 ? count : null;
};

/** Which goods, how many, and what it costs. Every amount comes from the server. */
export function OrderEditor(props: OrderEditorProps) {
  const { business, currency, initial, handHint, submits } = props;
  const t = useShopT();
  const ui = useT();
  const [lines, setLines] = useState<Line[]>(initial?.lines ?? []);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [goods, setGoods] = useState(props.goods);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<Goods | null>(null);
  const [code, setCode] = useState(initial?.code ?? '');
  const [kind, setKind] = useState<'' | 'percent' | 'amount'>(initial?.hand?.kind ?? '');
  const [value, setValue] = useState(initial?.hand?.value ?? '');
  const [route, setRoute] = useState(initial?.route ?? 'shipping');
  const selected = props.zones.find((zone) => zone.id === route);
  const [shipping, setShipping] = useState(initial?.shipping ?? '');
  /** `of` says for which choice this was calculated: an older one is never shown as the price of now. */
  const [answer, setAnswer] = useState<{ of: string; sum?: Sum; problem?: string }>();
  const { act, busy, problem } = useAct();
  const [again, setAgain] = useState(0);
  const latest = useRef(0);

  const input: OrderInput = {
    branchId: props.branchId,
    lines: lines.map(({ variantId, quantity }) => ({ variantId, quantity })),
    code: code.trim(),
    hand: kind && value.trim() ? { kind, value } : null,
    route,
    shipping: route === 'shipping' ? shipping.trim() : '',
  };
  const key = JSON.stringify([input, again]);
  const isNow = answer?.of === key;
  const sum = answer?.sum;
  const sumProblem = isNow ? answer.problem : undefined;

  const calculate = useEffectEvent(async (turn: number, of: string) => {
    const found = await sumOrder(business, input).catch(() => ({
      message: ui('ui.form.failed'),
      lines: undefined,
    }));
    // Only the newest answer counts: the older one belongs to other goods.
    if (turn !== latest.current) return;
    setAnswer((before) => ({
      of,
      sum: found.lines ? found : before?.sum,
      problem: found.message,
    }));
  });
  const hasLines = lines.length > 0;
  useEffect(() => {
    const turn = ++latest.current;
    if (!hasLines) return;
    const timer = setTimeout(() => void calculate(turn, key), 350);
    return () => clearTimeout(timer);
  }, [key, hasLines]);

  const put = (variantId: string, title: string, quantity: number) =>
    setLines((now) =>
      now.some((one) => one.variantId === variantId)
        ? now.map((one) =>
            one.variantId === variantId
              ? { ...one, quantity: Math.min(999, one.quantity + quantity) }
              : one,
          )
        : [...now, { variantId, title, quantity }],
    );
  const drop = (variantId: string) => {
    setLines((now) => now.filter((one) => one.variantId !== variantId));
    setTyped((now) => ({ ...now, [variantId]: '' }));
  };
  const priced = new Map(sum?.lines.map((one) => [one.variantId, one]));
  const gone = new Set(sum?.gone);
  const money = (amount: bigint) => <MoneyText value={{ amount, currency }} t={ui} />;
  const row = (label: string, amount: React.ReactNode, isStrong = false) => (
    <p
      className={
        isStrong
          ? 'flex justify-between gap-4 border-t border-border pt-3 text-md font-bold'
          : 'flex justify-between gap-4'
      }
    >
      <span>{label}</span>
      <span>{amount}</span>
    </p>
  );
  const wrongCount = lines.some(
    ({ variantId }) => typed[variantId] && countIn(typed[variantId]) === null,
  );
  const canSubmit = hasLines && isNow && !!sum && !sumProblem && !wrongCount && gone.size === 0;

  return (
    <div className="grid min-w-0 gap-10">
      <section className="grid min-w-0 gap-4">
        <h2 className="text-lg">{t('shop.orders.goods')}</h2>
        {hasLines ? (
          <ul className="max-w-2xl divide-y divide-border border-y border-border">
            {lines.map(({ variantId, title, quantity }) => {
              const text = typed[variantId] ?? '';
              const now = priced.get(variantId);
              const isShort = now?.free != null && now.free < quantity;
              return (
                <li key={variantId} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <span className="min-w-0 grow basis-full wrap-anywhere sm:basis-48">
                    {title}
                    <span className="block text-sm text-secondary">
                      {gone.has(variantId) ? (
                        <span className="text-danger">{t('shop.problems.gone')}</span>
                      ) : (
                        now && money(now.unitPrice)
                      )}
                      {isShort && (
                        <span className="text-danger"> · {t('shop.problems.sold_out')}</span>
                      )}
                    </span>
                  </span>
                  <span className="w-24">
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      aria-label={t('shop.orders.countOf', { name: title })}
                      aria-invalid={(text !== '' && countIn(text) === null) || undefined}
                      value={text || formatNumber(quantity, t.locale)}
                      onFocus={(event) => event.currentTarget.select()}
                      onChange={({ target }) => {
                        const count = countIn(target.value);
                        setTyped((all) => ({ ...all, [variantId]: target.value || ' ' }));
                        if (count !== null)
                          setLines((all) =>
                            all.map((one) =>
                              one.variantId === variantId ? { ...one, quantity: count } : one,
                            ),
                          );
                      }}
                      onBlur={() =>
                        countIn(text) !== null && setTyped((all) => ({ ...all, [variantId]: '' }))
                      }
                      className="min-h-control w-full rounded-md border border-field-border bg-surface-1 px-3 text-center aria-invalid:border-danger"
                    />
                  </span>
                  <span className="min-w-28 grow text-end sm:grow-0">
                    {now && money(now.total)}
                  </span>
                  <IconButton
                    label={t('shop.orders.removeOne', { name: title })}
                    icon={<X aria-hidden />}
                    onClick={() => drop(variantId)}
                  />
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-secondary">{t('shop.orders.goodsNone')}</p>
        )}
        {wrongCount && (
          <p role="alert" className="text-sm text-danger">
            {t('shop.orders.cannotCount')}
          </p>
        )}
      </section>

      <section className="grid min-w-0 gap-4">
        <form
          role="search"
          className="flex max-w-xl items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            act(async () => {
              setOpen(null);
              setGoods(await findGoods(business, search));
            });
          }}
        >
          <div className="min-w-0 flex-1">
            <TextField
              name="goods"
              label={t('shop.orders.findGoods')}
              value={search}
              onChange={({ target }) => setSearch(target.value)}
              autoComplete="off"
            />
          </div>
          <Button type="submit" busy={busy}>
            {t('shop.find')}
          </Button>
        </form>
        {goods.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {goods.map(({ id, name }) => (
              <li key={id}>
                <Button
                  aria-pressed={open?.id === id}
                  className="aria-pressed:border-accent aria-pressed:bg-accent-soft"
                  onClick={() =>
                    act(async () => {
                      const found = await openGoods(business, id, props.branchId);
                      setOpen(found);
                      if (!found) return t('shop.problems.gone');
                    })
                  }
                >
                  {name}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-secondary">{t('shop.orders.goodsNotFound')}</p>
        )}
        {open && (
          <div className="grid gap-3 border-s-2 border-border ps-4">
            <h3 className="font-medium">{open.name}</h3>
            <p className="text-sm text-secondary">{t('shop.orders.howMany')}</p>
            <VariantGrid
              key={open.id}
              rows={open.grid.rows}
              columns={open.grid.columns}
              cells={open.grid.cells}
              fields={['count']}
              saveLabel={t('shop.orders.addGoods')}
              summary={(changes) => {
                const count = changes.reduce(
                  (all, change) => all + (change.field === 'count' ? change.value : 0),
                  0,
                );
                return count > 0 ? t('shop.orders.addCount', { count }) : '';
              }}
              onSave={async (changes) => {
                for (const change of changes) {
                  if (change.field !== 'count' || change.value < 1) continue;
                  const variantId = open.grid.variantAt[`${change.row},${change.column}`];
                  if (variantId) put(variantId, open.titles[variantId] ?? open.name, change.value);
                }
                setOpen(null);
              }}
            />
          </div>
        )}
      </section>

      <section className="grid max-w-xl gap-5">
        <TextField
          name="code"
          kind="code"
          label={t('shop.code')}
          value={code}
          onChange={({ target }) => setCode(target.value)}
          maxLength={24}
          autoComplete="off"
        />
        {handHint !== null && (
          <div className="grid gap-5 sm:grid-cols-2">
            <SelectField
              name="handKind"
              label={t('shop.orders.handKind')}
              value={kind}
              onChange={({ target }) => {
                setKind(target.value as typeof kind);
                setValue('');
              }}
              options={[
                { value: '', label: t('shop.orders.handNone') },
                { value: 'percent', label: t('shop.kindPercent') },
                { value: 'amount', label: t('shop.kindAmount') },
              ]}
            />
            {kind && (
              <TextField
                name="handValue"
                kind="amount"
                unit={kind === 'percent' ? t('shop.percent') : undefined}
                label={t('shop.orders.handValue')}
                hint={handHint || undefined}
                value={value}
                onChange={({ target }) => setValue(target.value)}
                autoComplete="off"
              />
            )}
          </div>
        )}
        <SelectField
          name="route"
          required
          label={t('shop.freight.method')}
          value={route}
          onChange={(event) => setRoute(event.target.value)}
          options={[
            { value: 'shipping', label: t('shop.freight.usual') },
            { value: 'pickup', label: t('shop.freight.pickup') },
            ...props.zones.map((zone) => ({ value: zone.id, label: zone.name })),
            ...(route !== 'shipping' && route !== 'pickup' && !selected
              ? [{ value: route, label: t('shop.freight.unavailable') }]
              : []),
          ]}
        />
        {selected && (
          <div className="grid gap-1 text-sm text-secondary">
            <p className="wrap-anywhere">{selected.places.join('، ')}</p>
            <p>
              {money(selected.fee)} · {t('shop.freight.eta', { days: selected.days })}
            </p>
            {selected.freeFrom !== null && (
              <p>
                {t('shop.freight.threshold')} · {money(selected.freeFrom)}
              </p>
            )}
          </div>
        )}
        {route === 'shipping' && (
          <TextField
            name="shipping"
            kind="amount"
            unit={currency === 'IRR' ? ui('ui.amount.unit') : currency}
            label={t('shop.setting.shippingFee')}
            hint={t('shop.orders.shippingHint')}
            value={shipping}
            onChange={({ target }) => setShipping(target.value)}
            autoComplete="off"
          />
        )}
      </section>

      <section className="grid max-w-xl gap-4">
        <div role="status" className="grid gap-2">
          {hasLines && !isNow && (
            <p className="text-sm text-secondary">{t('shop.orders.calculating')}</p>
          )}
          {hasLines && sum && (
            <>
              {row(t('shop.orders.subtotal'), money(sum.subtotal))}
              {sum.discount > 0n &&
                row(
                  sum.discountName
                    ? t('shop.orders.discountNamed', { title: sum.discountName })
                    : t('shop.orders.byHand'),
                  money(-sum.discount),
                )}
              {sum.taxAdded > 0n && row(t('shop.orders.tax'), money(sum.taxAdded))}
              {row(
                t('shop.orders.shipping'),
                sum.shipping === 0n ? t('shop.orders.free') : money(sum.shipping),
              )}
              {row(t('shop.orders.pay'), money(sum.total), true)}
            </>
          )}
        </div>
        <p role="alert" className="text-sm text-danger empty:hidden">
          {hasLines ? (problem ?? sumProblem) : problem}
        </p>
        <div className="flex flex-wrap gap-3">
          {submits.map(({ label, onSubmit }, index) => (
            <Button
              key={label}
              variant={index === 0 ? 'primary' : 'secondary'}
              busy={busy}
              disabled={!canSubmit}
              onClick={() =>
                act(async () => {
                  const refused = await onSubmit(input, sum!.total);
                  // The prices may be other ones now: ask for them again.
                  if (refused) setAgain((now) => now + 1);
                  return refused;
                })
              }
            >
              {label}
            </Button>
          ))}
        </div>
      </section>
    </div>
  );
}
