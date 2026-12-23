'use client';

import {
  useId,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Segments } from '@/components/shell/segments';
import { Button } from '@/components/ui/button';
import { cx } from '@/components/ui/cx';
import { Skeleton } from '@/components/ui/skeleton';
import { useAct, type Answer } from '@/components/ui/use-act';
import { WithState, type LoadState } from '@/components/ui/with-state';
import { useT } from '@/lib/i18n/client';
import { formatAmount } from '@/lib/money';
import { formatNumber } from '@/lib/text/digits';
import {
  addressOf,
  changesOf,
  readSheet,
  type Typed,
  type VariantCell,
  type VariantCells,
  type VariantChange,
  type VariantField,
} from './variants';

type Option = { id: string; name: string };
type VariantGridProps = {
  /** Usually the colours. `colour` is data of the product, for example "#f3e9d2". */
  rows: readonly (Option & { colour?: string })[];
  /** Usually the sizes. */
  columns: readonly Option[];
  cells: VariantCells;
  /** What this person may edit, in this order. */
  fields?: readonly VariantField[];
  /** Without it the grid is only for reading. Gets only what is really different. */
  onSave?: (changes: VariantChange[]) => Answer;
  /** What stands in the cells before the person writes, for example what a customer has asked for. */
  initial?: Typed;
  /** The button and the line beside it, when they are not about saving: «ثبت سفارش», «۳ عدد». */
  saveLabel?: string;
  summary?: (changes: readonly VariantChange[]) => ReactNode;
  /** In a narrow place the button stays in sight, because the grid is much longer than a phone. */
  docked?: boolean;
  state?: LoadState;
  emptyAction?: ReactNode;
};

const KEYS: Record<string, [row: number, column: number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  Enter: [1, 0],
};

/**
 * Colour × size, edited like a sheet: arrow keys and Enter go to the next cell, cells copied from
 * Excel can be pasted, one value can fill all. In a narrow place each colour becomes a block with its
 * sizes below each other. Nothing is saved before the button.
 */
export function VariantGrid(props: VariantGridProps) {
  const { rows, columns, cells, fields = ['stock', 'price'], onSave, state, emptyAction } = props;
  const { initial = {}, saveLabel, summary, docked } = props;
  const t = useT();
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const [field, setField] = useState<VariantField>(fields[0] ?? 'stock');
  const [typed, setTyped] = useState<Typed>(initial);
  const [fill, setFill] = useState('');
  const [saved, setSaved] = useState(false);
  const { act, busy, problem, setProblem } = useAct();
  const { changes, wrong } = changesOf(cells, typed);

  const shown = (cell: VariantCell) =>
    field === 'price'
      ? formatAmount(cell.price, t.locale)
      : formatNumber(cell[field] ?? 0, t.locale);
  const wanted = field === 'count';
  function write(more: Record<string, string>) {
    setSaved(false);
    setProblem(undefined);
    setTyped((now) => ({ ...now, ...more }));
  }
  const inputAt = (row: number, column: number) =>
    root.current?.querySelector<HTMLInputElement>(`[data-cell="${row},${column}"]`);

  function move(event: KeyboardEvent<HTMLInputElement>, row: number, column: number) {
    const input = event.currentTarget;
    const [down, across] = KEYS[event.key] ?? [0, 0];
    let forward = across;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      // Inside the number the arrow moves the cursor; at its edge it goes to the next cell.
      const { selectionStart: start, selectionEnd: end, value } = input;
      const whole = start === 0 && end === value.length;
      const edge = event.key === 'ArrowRight' ? end === value.length : start === 0;
      if (!whole && !(start === end && edge)) return;
      const leftIsNext = getComputedStyle(root.current!).direction === 'rtl';
      forward = (event.key === 'ArrowLeft') === leftIsNext ? 1 : -1;
    }
    if (down === 0 && forward === 0) return;
    event.preventDefault();
    // Over variants that are not made.
    let next: HTMLInputElement | null | undefined;
    let [r, c] = [row, column];
    do {
      r += down;
      c += forward;
      next = inputAt(r, c);
    } while (!next && rows[r] && columns[c]);
    next?.focus();
    next?.select();
  }

  function paste(event: ClipboardEvent, row: number, column: number) {
    const sheet = readSheet(event.clipboardData.getData('text/plain'));
    if (sheet.length === 1 && sheet[0]!.length === 1) return; // one value: as always
    event.preventDefault();
    const more: Record<string, string> = {};
    sheet.forEach((line, r) =>
      line.forEach((text, c) => {
        const [toRow, toColumn] = [rows[row + r], columns[column + c]];
        if (toRow && toColumn && cells[toRow.id]?.[toColumn.id]) {
          more[addressOf(field, toRow.id, toColumn.id)] = text;
        }
      }),
    );
    write(more);
  }

  function fillAll() {
    const all = rows.flatMap((row) =>
      columns
        .filter((column) => cells[row.id]?.[column.id])
        .map((column) => [addressOf(field, row.id, column.id), fill] as const),
    );
    write(Object.fromEntries(all));
    setFill('');
  }
  function save() {
    const first = wrong[0];
    if (first) {
      // The wrong cell may be behind the other choice.
      setField(first.field);
      const [, row, column] = JSON.parse(first.address) as string[];
      requestAnimationFrame(() =>
        inputAt(
          rows.findIndex(({ id }) => id === row),
          columns.findIndex(({ id }) => id === column),
        )?.focus(),
      );
      return;
    }
    act(
      () => onSave!(changes),
      () => {
        setTyped({});
        setSaved(true);
      },
    );
  }
  const wrongHere = wrong.find((one) => one.field === field);
  const reasonText = (reason: string) =>
    reason === 'count' || reason === 'tooMany'
      ? t(`ui.variants.${reason === 'count' ? 'countProblem' : 'tooMany'}`)
      : t(
          `ui.amount.problems.${reason === 'empty' ? 'format' : (reason as 'format' | 'negative')}`,
        );
  const cellClass = field === 'price' ? '@2xl:min-w-32' : '@2xl:min-w-20';
  return (
    <WithState
      t={t}
      state={state}
      loading={
        <>
          <Skeleton className="h-control w-56" />
          <Skeleton className="h-48 w-full" />
        </>
      }
      empty={
        (rows.length === 0 || columns.length === 0) && {
          title: t('ui.variants.noneTitle'),
          text: t('ui.variants.noneText'),
          action: emptyAction,
        }
      }
    >
      <div ref={root} className="@container grid min-w-0 grid-cols-1 gap-4">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          {fields.length > 1 && (
            <Segments
              // The choice can also change by itself, on the way to a wrong cell.
              key={field}
              label={t('ui.variants.field')}
              value={field}
              options={fields.map((value) => ({ value, label: t(`ui.variants.${value}`) }))}
              onChange={setField}
            />
          )}
          {onSave && !wanted && (
            <form
              className="flex min-w-0 flex-wrap items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (fill.trim()) fillAll();
              }}
            >
              <input
                aria-label={t('ui.variants.cell', {
                  row: t('ui.variants.fill'),
                  column: t(`ui.variants.${field}`),
                })}
                placeholder={t('ui.variants.fill')}
                inputMode="numeric"
                autoComplete="off"
                value={fill}
                onChange={(event) => setFill(event.target.value)}
                className="min-h-control w-44 max-w-full min-w-0 rounded-md border border-field-border bg-surface-1 px-3 text-md placeholder:text-muted lg:text-sm"
              />
              <Button type="submit" disabled={!fill.trim()}>
                {t('ui.variants.fillAll')}
              </Button>
            </form>
          )}
        </div>
        <div className="min-w-0 @2xl:overflow-x-auto">
          {/* The roles are written out, because browsers drop them when `display` changes. */}
          <table role="table" className="block w-full text-sm leading-table @2xl:table">
            <caption className="sr-only">
              {t('ui.variants.cell', {
                row: t('ui.variants.label'),
                column: t(`ui.variants.${field}`),
              })}
            </caption>
            <thead role="rowgroup" className="sr-only @2xl:not-sr-only @2xl:table-header-group">
              <tr role="row" className="@2xl:table-row">
                <td role="cell" className="@2xl:table-cell" />
                {columns.map((column) => (
                  <th
                    key={column.id}
                    role="columnheader"
                    scope="col"
                    className="px-1 pb-2 text-center font-medium text-secondary @2xl:table-cell"
                  >
                    <bdi>{column.name}</bdi>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody role="rowgroup" className="grid gap-5 @2xl:table-row-group">
              {rows.map((row, r) => (
                <tr
                  key={row.id}
                  role="row"
                  className="grid grid-cols-3 gap-x-2 gap-y-2 @2xl:table-row"
                >
                  <th
                    role="rowheader"
                    scope="row"
                    className="col-span-full text-start text-md font-medium @2xl:table-cell @2xl:max-w-48 @2xl:min-w-28 @2xl:border-t @2xl:border-border @2xl:py-1 @2xl:pe-3 @2xl:text-sm"
                  >
                    <span className="flex items-center gap-2">
                      {row.colour && (
                        <svg
                          aria-hidden
                          viewBox="0 0 20 20"
                          className="size-5 shrink-0 stroke-field-border"
                        >
                          <circle cx="10" cy="10" r="9" fill={row.colour} />
                        </svg>
                      )}
                      {row.name}
                    </span>
                  </th>
                  {columns.map((column, c) => {
                    const cell = cells[row.id]?.[column.id];
                    const address = addressOf(field, row.id, column.id);
                    const isWrong = wrong.some((one) => one.address === address);
                    const isChanged = changes.some(
                      (one) =>
                        one.field === field && one.row === row.id && one.column === column.id,
                    );
                    return (
                      <td
                        key={column.id}
                        role="cell"
                        className={cx(
                          'grid min-w-0 content-start gap-1 @2xl:table-cell @2xl:border-t @2xl:border-border @2xl:p-1',
                          cellClass,
                        )}
                      >
                        <span aria-hidden className="text-xs text-secondary @2xl:hidden">
                          <bdi>{column.name}</bdi>
                        </span>
                        {!cell && (
                          <span className="flex min-h-control items-center justify-center rounded-sm bg-surface-2 px-1 text-xs text-secondary">
                            {t('ui.variants.missing')}
                          </span>
                        )}
                        {cell && wanted && cell.stock === 0 && (
                          <span className="flex min-h-control items-center justify-center rounded-sm bg-surface-2 px-1 text-xs text-secondary">
                            {t('ui.variants.none')}
                          </span>
                        )}
                        {cell && !onSave && (
                          <span className="flex min-h-control items-center justify-center">
                            {shown(cell)}
                          </span>
                        )}
                        {cell && onSave && !(wanted && cell.stock === 0) && (
                          <input
                            data-cell={`${r},${c}`}
                            aria-label={t('ui.variants.cell', {
                              row: row.name,
                              column: column.name,
                            })}
                            aria-describedby={wanted ? `${id}-${r}-${c}` : undefined}
                            aria-invalid={isWrong || undefined}
                            inputMode="numeric"
                            autoComplete="off"
                            value={typed[address] ?? shown(cell)}
                            onChange={(event) => write({ [address]: event.target.value })}
                            onFocus={(event) => event.target.select()}
                            onKeyDown={(event) => move(event, r, c)}
                            onPaste={(event) => paste(event, r, c)}
                            className={cx(
                              'min-h-control w-full min-w-0 rounded-sm border border-field-border bg-surface-1 px-1 text-center text-md aria-invalid:border-danger aria-invalid:text-danger lg:text-sm',
                              // Not only by colour: a changed value is also bold, and counted below.
                              isChanged && 'bg-accent-soft font-bold',
                            )}
                          />
                        )}
                        {cell && wanted && cell.stock > 0 && (
                          <span
                            id={`${id}-${r}-${c}`}
                            className="block pt-0.5 text-center text-xs text-secondary"
                          >
                            {t('ui.variants.inStock', { count: cell.stock })}
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {onSave && (
          <div
            className={cx(
              'grid gap-2',
              docked &&
                'tall:sticky bottom-(--frame-bottom) z-10 border-t border-border bg-surface-1 py-3 @2xl:static @2xl:border-t-0 @2xl:py-0',
            )}
          >
            {!wanted && (
              <p className="hidden text-sm text-secondary pointer-fine:block">
                {t('ui.variants.paste')}
              </p>
            )}
            {(problem ?? wrongHere) && (
              <p role="alert" className="text-sm text-danger">
                {problem ?? reasonText(wrongHere!.reason)}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button
                variant="primary"
                busy={busy}
                disabled={changes.length + wrong.length === 0}
                onClick={save}
              >
                {saveLabel ?? t('ui.variants.save')}
              </Button>
              {Object.keys(typed).length > 0 && (
                <Button
                  variant="quiet"
                  onClick={() => {
                    setTyped({});
                    setProblem(undefined);
                    inputAt(0, 0)?.focus();
                  }}
                >
                  {t('ui.variants.reset')}
                </Button>
              )}
              <p role="status" className="text-sm text-secondary">
                {wrong.length > 0 && `${t('ui.variants.wrong', { count: wrong.length })} `}
                {summary?.(changes)}
                {!summary &&
                  changes.length > 0 &&
                  t('ui.variants.changed', { count: changes.length })}
                {saved && t('ui.variants.saved')}
              </p>
            </div>
          </div>
        )}
      </div>
    </WithState>
  );
}
