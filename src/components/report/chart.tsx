'use client';

import { useState, type ReactNode } from 'react';
import { cx } from '@/components/ui/cx';
import { Skeleton } from '@/components/ui/skeleton';
import { Table } from '@/components/ui/table';
import { WithState, type LoadState } from '@/components/ui/with-state';
import { useT } from '@/lib/i18n/client';
import { directionOf } from '@/lib/i18n/locale';
import { peakOf, scaleOf } from './scale';

export type ChartPoint = {
  /** The day or month: «شنبه», «مهر». */
  label: string;
  value: bigint;
  /** The value for people: «۱۸٬۵۰۰٬۰۰۰ تومان». */
  shown: string;
  /** Short, for above a bar: «۱۸٫۵ م». Without it only the line above the chart has the value. */
  short?: string;
};

type ChartProps = {
  /** The answer in one sentence. It is the title: people read it before the picture. */
  conclusion: ReactNode;
  /** What is measured: «فروش روزانه». */
  measure: string;
  points: readonly ChartPoint[];
  /** The oldest first. In Persian time runs from right to left. */
  kind?: 'bars' | 'line';
  /** A target, as a line across the chart. */
  goal?: { label: string; value: bigint };
  how?: ReactNode;
  state?: LoadState;
};

/** The space beside the first and the last point, in percent. */
const EDGE = 5;
/** Space above for the labels and below for the names of the days, in percent of the height. */
const TOP = 14;
const HEIGHT = 70;

/**
 * One measure over time: the conclusion, the chart, the same numbers as a table, and how they were
 * calculated. One quiet colour; the point that is read has the strong one. All places are attributes
 * in percent, because the security policy allows no style in the HTML and so nothing is distorted.
 */
export function Chart(props: ChartProps) {
  const { conclusion, measure, points, kind = 'bars', goal, how, state } = props;
  const t = useT();
  const [chosen, setChosen] = useState<number>();
  const rtl = directionOf(t.locale) === 'rtl';
  const values = points.map(({ value }) => value);
  const { place, zero } = scaleOf(goal ? [...values, goal.value] : values);
  const y = (value: bigint) => TOP + (place(value) * HEIGHT) / 100;
  const base = TOP + (zero * HEIGHT) / 100;
  const step = (100 - 2 * EDGE) / Math.max(points.length, 1);
  const x = (index: number) => {
    const from = EDGE + step * (index + 0.5);
    return rtl ? 100 - from : from;
  };
  const peak = peakOf(values);
  const read = points[chosen ?? peak];
  const at = chosen !== undefined && chosen < points.length ? chosen : peak;
  const percent = (value: number) => `${value}%`;
  // The names of the days: at most seven on a wide place, five on a narrow one, always the last.
  const every = (most: number) => Math.max(1, Math.ceil(points.length / most));
  const isNamed = (index: number, most: number) => (points.length - 1 - index) % every(most) === 0;
  return (
    <WithState
      t={t}
      state={state}
      loading={
        <>
          <Skeleton className="h-6 w-3/4" />
          <Skeleton className="h-56 w-full" />
        </>
      }
      empty={
        points.length === 0 && { title: t('ui.chart.noneTitle'), text: t('ui.chart.noneText') }
      }
    >
      <figure className="@container grid min-w-0 gap-3">
        <figcaption className="grid gap-1">
          <strong className="text-lg leading-title font-bold">{conclusion}</strong>
          <span className="text-sm text-secondary">{measure}</span>
        </figcaption>
        {read && (
          <p aria-hidden className="text-sm">
            <span className="text-secondary">
              {chosen === undefined && `${t('ui.chart.highest')} · `}
              {read.label}:{' '}
            </span>
            <strong className="font-medium">
              <bdi>{read.shown}</bdi>
            </strong>
          </p>
        )}
        {/* For the eyes only: the table below has the same numbers for everybody. */}
        <svg
          aria-hidden
          className="h-56 w-full overflow-visible"
          onPointerLeave={() => setChosen(undefined)}
        >
          <line
            x1="0"
            x2="100%"
            y1={percent(base)}
            y2={percent(base)}
            className="stroke-field-border"
          />
          {kind === 'bars' &&
            points.map(({ label, value }, index) => {
              const top = y(value > 0n ? value : 0n);
              const bottom = y(value < 0n ? value : 0n);
              const width = Math.min(step * 0.7, 9);
              return (
                <rect
                  key={label + index}
                  x={percent(x(index) - width / 2)}
                  width={percent(width)}
                  y={percent(top)}
                  height={percent(bottom - top)}
                  rx="3"
                  className={index === at ? 'fill-primary' : 'fill-field-border'}
                />
              );
            })}
          {kind === 'line' &&
            points
              .slice(1)
              .map(({ label, value }, index) => (
                <line
                  key={label + index}
                  x1={percent(x(index))}
                  y1={percent(y(points[index]!.value))}
                  x2={percent(x(index + 1))}
                  y2={percent(y(value))}
                  strokeWidth="2"
                  strokeLinecap="round"
                  className="stroke-primary"
                />
              ))}
          {kind === 'line' && read && (
            <>
              <line
                x1={percent(x(at))}
                x2={percent(x(at))}
                y1={percent(TOP)}
                y2={percent(TOP + HEIGHT)}
                className="stroke-border"
              />
              <circle
                cx={percent(x(at))}
                cy={percent(y(read.value))}
                r="5"
                strokeWidth="2"
                className="fill-primary stroke-surface-1"
              />
            </>
          )}
          {goal && (
            <>
              <line
                x1="0"
                x2="100%"
                y1={percent(y(goal.value))}
                y2={percent(y(goal.value))}
                strokeWidth="2"
                className="stroke-accent"
              />
              <text
                // At the oldest point, where people start to read.
                x={rtl ? '100%' : '0'}
                y={percent(y(goal.value))}
                dy="-6"
                className="fill-primary text-xs"
              >
                {goal.label}
              </text>
            </>
          )}
          {kind === 'bars' &&
            points.map(({ label, value, short }, index) =>
              short && (index === peak || index === points.length - 1 || index === chosen) ? (
                <text
                  key={label + index}
                  x={percent(x(index))}
                  y={percent(y(value > 0n ? value : 0n))}
                  dy="-6"
                  textAnchor="middle"
                  className={cx(
                    'fill-primary text-xs font-medium',
                    // Two labels side by side would touch each other.
                    index !== at && Math.abs(index - at) < 2 && 'hidden',
                  )}
                >
                  {short}
                </text>
              ) : null,
            )}
          {points.map(({ label }, index) => (
            <text
              key={label + index}
              x={percent(x(index))}
              y="97%"
              textAnchor="middle"
              className={cx(
                'fill-secondary text-xs',
                !isNamed(index, 7) && '@md:hidden',
                !isNamed(index, 5) && 'hidden',
                isNamed(index, 7) && '@md:inline',
              )}
            >
              {label}
            </text>
          ))}
          {/* The whole column answers to mouse and finger, not only the bar. */}
          {points.map(({ label }, index) => (
            <rect
              key={label + index}
              x={percent(x(index) - step / 2)}
              width={percent(step)}
              y="0"
              height="100%"
              className="fill-transparent"
              onPointerEnter={() => setChosen(index)}
              onPointerDown={() => setChosen(index)}
            />
          ))}
        </svg>
        <div className="flex flex-wrap items-start gap-x-6 text-sm">
          <details className="min-w-0 open:w-full">
            <summary className="flex min-h-control w-fit items-center underline underline-offset-4">
              {t('ui.chart.table')}
            </summary>
            <div className="max-w-md pb-3">
              <Table
                caption={measure}
                rows={points.map((point, index) => ({ ...point, id: String(index) }))}
                rowKey={({ id }) => id}
                columns={[
                  { key: 'label', header: t('ui.chart.period'), cell: ({ label }) => label },
                  {
                    key: 'value',
                    header: measure,
                    numeric: true,
                    cell: ({ shown }) => <bdi>{shown}</bdi>,
                  },
                ]}
              />
            </div>
          </details>
          {how && (
            <details className="min-w-0 open:w-full">
              <summary className="flex min-h-control w-fit items-center underline underline-offset-4">
                {t('ui.chart.how')}
              </summary>
              <div className="max-w-prose pb-3 text-secondary">{how}</div>
            </details>
          )}
        </div>
      </figure>
    </WithState>
  );
}
