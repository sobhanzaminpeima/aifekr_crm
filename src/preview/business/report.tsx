'use client';

import { useState } from 'react';
import { Chart } from '@/components/report/chart';
import { Segments } from '@/components/shell/segments';
import { ButtonLink } from '@/components/ui/button';
import { Table } from '@/components/ui/table';
import { MoneyText, NumberText } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';
import { money, type Money } from '@/lib/money';
import { formatNumber } from '@/lib/text/digits';
import { formatDay, weekdayName } from '@/lib/time';
import { business } from '@/messages/preview';
import { fill } from '../parts/text';
import {
  dayOfSale,
  fa,
  FIRST_CODE,
  GOAL,
  moneyText,
  products,
  sales,
  startStock,
  toman,
} from './data';
import { Page } from './gate';
import { useBusiness } from './store';

const text = business.report;
type Range = keyof typeof text.ranges;
const LENGTH: Record<Range, number> = { week: 7, month: 30 };
/** Sold in the last seven days. In thirty days it was three times as much. */
const SOLD = { ava: 28, hoodie: 22, jeans: 19, satin: 17 } as const;

export function Report() {
  const t = useT();
  const { newSum, orders, state, to } = useBusiness();
  const [range, setRange] = useState<Range>('week');
  const all: Money[] = sales.map((thousands, index) => {
    const { amount } = toman(thousands * 1000);
    return money(index === sales.length - 1 ? amount + newSum.amount : amount, 'IRR');
  });
  const from = all.length - LENGTH[range];
  const shown = all.slice(from);
  const total = shown.reduce((sum, { amount }) => sum + amount, 0n);
  const best = shown.reduce((top, { amount }, i) => (amount > shown[top]!.amount ? i : top), 0);
  const dayName = (index: number) =>
    from + index === all.length - 1 ? text.today : weekdayName(dayOfSale(from + index), 'fa');
  const conclusion = fill(range === 'week' ? text.week : text.month, fa, {
    total: moneyText(money(total, 'IRR')),
    day: dayName(best),
  });
  const newLines = orders
    .filter(({ code }) => code >= `SH-${FIRST_CODE}`)
    .flatMap(({ lines }) => lines);
  const rows = products
    .map(({ id, name }) => {
      const now = newLines
        .filter(({ product }) => product === id)
        .reduce((sum, { count }) => sum + count, 0);
      const count = SOLD[id] * (range === 'week' ? 1 : 3) + now;
      const { price } = Object.values(Object.values(startStock[id])[0]!).find(Boolean)!;
      return { id, name, count, amount: money(price.amount * BigInt(count), 'IRR') };
    })
    .sort((one, other) => (other.amount.amount > one.amount.amount ? 1 : -1));
  return (
    <Page
      title={business.screens.report}
      empty={
        state === 'empty' && {
          title: fa('ui.chart.noneTitle'),
          text: fa('ui.chart.noneText'),
          action: <ButtonLink href={to('home')}>{business.toHome}</ButtonLink>,
        }
      }
    >
      <Segments
        label={text.range}
        value={range}
        options={(Object.keys(text.ranges) as Range[]).map((value) => ({
          value,
          label: text.ranges[value],
        }))}
        onChange={setRange}
      />
      <div className="grid max-w-4xl gap-10">
        <Chart
          key={range}
          kind={range === 'week' ? 'bars' : 'line'}
          conclusion={conclusion}
          measure={text.measure}
          goal={{ label: text.goal, value: toman(GOAL * 1000).amount }}
          how={text.how}
          points={shown.map((value, index) => ({
            label:
              range === 'week'
                ? dayName(index)
                : // Only the number of the day and the month fit below a line.
                  formatDay(dayOfSale(from + index), 'fa')
                    .split(' ')
                    .slice(0, 2)
                    .join(' '),
            value: value.amount,
            shown: moneyText(value),
            short: fill(text.million, fa, {
              count: formatNumber(Math.round(Number(value.amount / 100_000n) / 10) / 10, 'fa'),
            }),
          }))}
        />
        <section className="grid content-start gap-3">
          <h2 className="text-lg">{text.best}</h2>
          <Table
            caption={text.best}
            rows={rows}
            rowKey={({ id }) => id}
            columns={[
              { key: 'product', header: text.columns.product, cell: ({ name }) => name },
              {
                key: 'count',
                header: text.columns.count,
                numeric: true,
                cell: ({ count }) => <NumberText value={count} t={t} />,
              },
              {
                key: 'amount',
                header: text.columns.amount,
                numeric: true,
                cell: ({ amount }) => <MoneyText value={amount} t={t} />,
              },
            ]}
          />
          <p>
            <ButtonLink href={to('orders')}>{text.orders}</ButtonLink>
          </p>
        </section>
      </div>
    </Page>
  );
}
