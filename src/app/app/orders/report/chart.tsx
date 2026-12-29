'use client';

import { Chart, type ChartPoint } from '@/components/report/chart';

/** The conclusion is written on the server, because it needs the words of the shop. */
export const SalesChart = (props: {
  conclusion: string;
  measure: string;
  how: string;
  points: ChartPoint[];
}) => <Chart {...props} kind={props.points.length <= 7 ? 'bars' : 'line'} />;
