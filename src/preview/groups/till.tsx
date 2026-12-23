'use client';

import { Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { TillFrame } from '@/components/shell/till-frame';
import { IconButton } from '@/components/ui/icon-button';
import { MoneyText, NumberText } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';
import { money } from '@/lib/money';
import { groups, shop } from '@/messages/preview';
import { fill } from '../parts/text';

const text = groups.frame.till;
const PRICES = [1_890_000n, 1_280_000n, 420_000n, 1_650_000n, 980_000n, 540_000n];
const priceOf = (index: number) => PRICES[index]! * 10n;

/** The point of sale with a few products to tap. The whole screen comes in a later slice. */
export function SampleTill() {
  const t = useT();
  const [basket, setBasket] = useState<Record<number, number>>({ 0: 1, 2: 2 });
  const change = (index: number, step: 1 | -1) =>
    setBasket((now) => ({ ...now, [index]: Math.max(0, (now[index] ?? 0) + step) }));
  const lines = Object.entries(basket)
    .map(([index, count]) => ({ index: Number(index), count }))
    .filter(({ count }) => count > 0);
  const total = lines.reduce((sum, { index, count }) => sum + priceOf(index) * BigInt(count), 0n);
  return (
    <TillFrame
      place={{ name: shop.name, detail: text.detail }}
      cashier={text.cashier}
      leave="/preview/parts"
      count={lines.reduce((sum, { count }) => sum + count, 0)}
      total={money(total, 'IRR')}
      onPay={async () => text.paid}
      basket={
        <ul className="divide-y divide-border">
          {lines.map(({ index, count }) => (
            <li key={index} className="flex items-center gap-2 py-2">
              <span className="min-w-0 grow">
                <span className="block font-medium">{text.products[index]}</span>
                <span className="text-sm text-secondary">
                  <MoneyText value={money(priceOf(index) * BigInt(count), 'IRR')} t={t} />
                </span>
              </span>
              <IconButton
                label={fill(text.less, t, { name: text.products[index]! })}
                icon={<Minus aria-hidden />}
                onClick={() => change(index, -1)}
              />
              <NumberText value={count} t={t} />
              <IconButton
                label={fill(text.more, t, { name: text.products[index]! })}
                icon={<Plus aria-hidden />}
                onClick={() => change(index, 1)}
              />
            </li>
          ))}
        </ul>
      }
    >
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {text.products.map((name, index) => (
          <li key={name}>
            <button
              type="button"
              onClick={() => change(index, 1)}
              className="grid min-h-28 w-full content-between gap-2 rounded-md border border-border bg-surface-1 p-4 text-start hover:border-field-border"
            >
              <span className="text-md font-medium">{name}</span>
              <span className="text-secondary">
                <MoneyText value={money(priceOf(index), 'IRR')} t={t} />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </TillFrame>
  );
}
