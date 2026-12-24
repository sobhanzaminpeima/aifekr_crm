'use client';

import { Chart, type ChartPoint } from '@/components/report/chart';
import { useT } from '@/lib/i18n/client';
import { formatMoney, money } from '@/lib/money';
import { formatNumber, localDigits } from '@/lib/text/digits';
import { addDays, weekdayName, type Day } from '@/lib/time';
import { groups } from '@/messages/preview';
import { fill } from '../parts/text';
import type { GroupProps } from './group-page';

const text = groups.report;
const SATURDAY: Day = '2026-12-19';
/** In thousand toman. */
const week = [14_200, 16_800, 12_500, 18_400, 21_300, 31_200, 13_600];
const month = [
  9, 11, 8, 12, 10, 13, 7, 10, 12, 9, 14, 11, 13, 10, 16, 18, 17, 21, 19, 23, 20, 24, 22, 27, 25,
  29, 26, 31, 28, 30,
].map((millions) => millions * 1000);
const profit = [18_000, -7_400, 6_200, 14_900, 23_100];

export function ReportGroup({ state, load }: GroupProps) {
  const t = useT();
  const long = state === 'long';
  const point = (label: string, thousands: number): ChartPoint => {
    const value = BigInt(thousands) * 10_000n * (long ? 1_000_000n : 1n);
    const millions = formatNumber(Math.round(thousands / 1000), t.locale);
    return {
      label,
      value,
      shown: formatMoney(money(value, 'IRR'), t),
      short: long ? undefined : fill(text.million, t, { count: millions }),
    };
  };
  const points = (values: readonly number[], labels: readonly string[]) =>
    state === 'empty' ? [] : values.map((value, index) => point(labels[index]!, value));
  return (
    <div className="grid gap-x-16 gap-y-14 lg:grid-cols-2">
      <Chart
        conclusion={text.weekConclusion}
        measure={text.weekMeasure}
        points={points(
          week,
          week.map((_, index) => weekdayName(addDays(SATURDAY, index), t.locale)),
        )}
        goal={long ? undefined : { label: text.goal, value: 200_000_000n }}
        how={text.how}
        state={load}
      />
      <Chart
        kind="line"
        conclusion={text.monthConclusion}
        measure={text.monthMeasure}
        points={points(
          month,
          month.map((_, index) => localDigits(index + 1, t.locale)),
        )}
        how={text.how}
        state={load}
      />
      <Chart
        conclusion={text.profitConclusion}
        measure={text.profitMeasure}
        points={points(profit, text.months)}
        state={load}
      />
    </div>
  );
}
