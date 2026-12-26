import type { Report, ReportRow } from '@/lib/reports';
import {
  DATASET_NAMES,
  DATASETS,
  spec as specSchema,
  type By,
  type Measure,
  type Spec,
} from '@/lib/reports/spec';
import type { MessageKey, Translate } from '@/lib/i18n/translate';
import { formatMoney, money } from '@/lib/money';
import { formatNumber, localDigits } from '@/lib/text/digits';
import {
  addDays,
  dayFrom,
  formatDay,
  isDay,
  monthName,
  partsOf,
  periodDays,
  RANGES,
  readDay,
  type Calendar,
  type Day,
} from '@/lib/time';
import { messagesOf } from '@/messages';

export const REPORTS = '/app/reports';
type Query = Record<string, string | string[] | undefined>;
const text = (query: Query, name: string) => {
  const value = query[name];
  return typeof value === 'string' ? value.slice(0, 100) : '';
};

/** The address of a description. Reading it back gives the same one. */
export function viewOf(spec: Spec, more: Record<string, string> = {}): string {
  const { dataset, measure, by, range, branchId, ownerId } = spec;
  return `${REPORTS}/view?${new URLSearchParams({
    data: dataset,
    measure,
    by,
    ...(typeof range === 'string' ? { range } : { range: 'own', from: range.from, to: range.to }),
    ...(branchId ? { branch: branchId } : {}),
    ...(ownerId ? { member: ownerId } : {}),
    ...more,
  })}`;
}

/**
 * An address → a description. What does not fit becomes the nearest that does, and `changed` says so,
 * because somebody may only have changed the first field of the form.
 */
export function specOf(query: Query, calendar: Calendar): { spec: Spec; changed: boolean } | null {
  const dataset = DATASET_NAMES.find((name) => name === text(query, 'data'));
  if (!dataset) return null;
  const { measures, by } = DATASETS[dataset] as {
    measures: readonly Measure[];
    by: readonly By[];
  };
  const measure = measures.find((one) => one === text(query, 'measure'));
  const group = by.find((one) => one === text(query, 'by'));
  const day = (name: string): Day | null => {
    const typed = text(query, name);
    if (isDay(typed)) return typed;
    const read = readDay(typed, calendar);
    return read.ok ? read.day : null;
  };
  const [from, to] = [day('from'), day('to')];
  const named = RANGES.find((one) => one === text(query, 'range'));
  const isOwn = !named && from !== null && to !== null;
  const read = specSchema.safeParse({
    dataset,
    measure: measure ?? measures[0],
    by: group ?? by[0],
    range: isOwn ? { from, to } : (named ?? 'thisMonth'),
    branchId: text(query, 'branch') || undefined,
    ownerId: text(query, 'member') || undefined,
  });
  return read.success
    ? { spec: read.data, changed: !measure || !group || (!named && !isOwn) }
    : null;
}

const word = (t: Translate, group: string, key: string): string => {
  const names: Record<string, object | string> = messagesOf.fa.reports.names;
  const known = Object.hasOwn(names, group) ? names[group] : null;
  return typeof known === 'object' && known && Object.hasOwn(known, key)
    ? t(`reports.names.${group}.${key}` as MessageKey)
    : t('reports.names.unknown');
};
/** The name of one row, in the words of the program. */
export function rowName(t: Translate, report: Report, { key, label }: ReportRow): string {
  const { calendar, spec } = report;
  if (label) return label;
  const { shop, invoice } = messagesOf.fa;
  switch (spec.by) {
    case 'day':
      return isDay(key) ? formatDay(key, t.locale, undefined, calendar) : key;
    case 'month': {
      const [year, month] = key.split('-').map(Number);
      const day = dayFrom({ year: year!, month: month!, day: 1 }, calendar);
      return day ? `${monthName(day, t.locale, calendar)} ${localDigits(year!, t.locale)}` : key;
    }
    case 'channel':
      return Object.hasOwn(shop.orders.channels, key)
        ? t(`shop.orders.channels.${key as 'manual'}`)
        : word(t, 'source', key);
    case 'state':
      return Object.hasOwn(shop.orders.status, key)
        ? t(`shop.orders.status.${key as 'draft'}`)
        : key;
    case 'method':
      return Object.hasOwn(invoice.methods, key) ? t(`invoice.methods.${key as 'cash'}`) : key;
    default:
      return word(t, spec.by, key);
  }
}

export const shown = (t: Translate, { currency }: Report, value: bigint): string =>
  currency ? formatMoney(money(value, currency), t) : formatNumber(value, t.locale);

/** Days and months without anything are zero and not missing, or the picture would lie. */
export function pointsOf(report: Report, today: Day): ReportRow[] {
  const { rows, spec, days, calendar } = report;
  const has = new Map(rows.map((row) => [row.key, row]));
  const last = days.to < today || spec.dataset === 'tasks' ? days.to : today;
  const out: ReportRow[] = [];
  const isDays = spec.by === 'day';
  for (let day = days.from; day <= last;) {
    const { year, month } = partsOf(day, calendar);
    const key = isDays ? day : `${year}-${String(month).padStart(2, '0')}`;
    out.push(has.get(key) ?? { key, label: null, value: 0n });
    day = isDays ? addDays(day, 1) : periodDays(day, 'month', calendar).next;
  }
  return out;
}

export const titleOf = (t: Translate, { dataset, measure, by }: Spec): string =>
  `${t(`reports.data.${dataset}`)} · ${t(`reports.measures.${measure}`)} · ${t('reports.byLabel', {
    by: t(`reports.by.${by}`),
  })}`;
