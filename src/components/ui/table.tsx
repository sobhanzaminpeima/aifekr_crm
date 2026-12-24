import type { ReactNode } from 'react';
import { cx } from './cx';

export type Column<Row> = {
  key: string;
  header: string;
  cell: (row: Row) => ReactNode;
  /** Numbers stand at the end side, so that they can be compared. */
  numeric?: boolean;
  /** Only where the table has room for it. The page of the row must say it too. */
  wideOnly?: boolean;
  /** The menu of a row: in the corner of its card, without a label of its own. */
  corner?: boolean;
};

export type RowChoice<Row> = {
  /** «انتخاب» */
  header: string;
  /** The name of the box of one row, for screen readers. */
  label: (row: Row) => string;
  isOn: (row: Row) => boolean;
  onToggle: (row: Row) => void;
};

type TableProps<Row> = {
  /** What the table shows, for screen readers. */
  caption: string;
  columns: readonly Column<Row>[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  /** Rows can be chosen for work on several, see <BulkBar>. Only inside a client component. */
  choice?: RowChoice<Row>;
};

/**
 * A table that becomes a list of cards when its own place is narrow, not only the window. The roles
 * are written out, because browsers drop them when `display` changes. The first column is the name
 * of the row.
 */
export function Table<Row>({ caption, columns, rows, rowKey, choice }: TableProps<Row>) {
  const hasCorner = columns.some(({ corner }) => corner);
  return (
    <div className="@container min-w-0">
      <table role="table" className="block w-full text-sm leading-table @xl:table">
        <caption className="sr-only">{caption}</caption>
        <thead role="rowgroup" className="sr-only @xl:not-sr-only @xl:table-header-group">
          <tr role="row" className="@xl:table-row">
            {choice && (
              <td role="cell" className="border-b border-field-border @xl:table-cell">
                <span className="sr-only">{choice.header}</span>
              </td>
            )}
            {columns.map((column) => (
              <th
                key={column.key}
                role="columnheader"
                scope="col"
                className={cx(
                  'border-b border-field-border px-3 py-2 font-medium text-secondary @xl:table-cell',
                  column.numeric ? 'text-end' : 'text-start',
                  column.wideOnly && 'hidden',
                  '@xl:wrap-break-word',
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup" className="grid gap-3 @xl:table-row-group">
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              role="row"
              className="relative grid gap-1.5 rounded-md border border-border bg-surface-1 px-4 py-3 @xl:table-row @xl:rounded-none @xl:border-0 @xl:bg-transparent"
            >
              {choice && (
                <td
                  role="cell"
                  className="absolute end-1 top-1 @xl:static @xl:table-cell @xl:w-control @xl:border-b @xl:border-border @xl:align-middle"
                >
                  <label className="grid size-control place-items-center">
                    <input
                      type="checkbox"
                      aria-label={choice.label(row)}
                      checked={choice.isOn(row)}
                      onChange={() => choice.onToggle(row)}
                      className="size-5 accent-action"
                    />
                  </label>
                </td>
              )}
              {columns.map((column, index) => {
                const Cell = index === 0 ? 'th' : 'td';
                return (
                  <Cell
                    key={column.key}
                    role={index === 0 ? 'rowheader' : 'cell'}
                    scope={index === 0 ? 'row' : undefined}
                    className={cx(
                      'min-w-0 justify-between gap-x-4 font-normal @max-xs:flex-wrap @xl:table-cell @xl:border-b @xl:border-border @xl:px-3 @xl:py-3',
                      column.wideOnly ? 'hidden' : 'flex',
                      column.corner && 'absolute end-1 top-1 @xl:static',
                      index === 0 && 'text-start font-medium',
                      index === 0 && (choice || hasCorner) && 'pe-10 @xl:pe-3',
                      column.numeric && '@xl:text-end',
                      // Only the name may be cut inside a word; the other columns keep room for whole words.
                      index > 0 && '@xl:wrap-break-word',
                    )}
                  >
                    {index > 0 && !column.corner && (
                      <span aria-hidden className="text-secondary @xs:shrink-0 @xl:hidden">
                        {column.header}
                      </span>
                    )}
                    <span className="min-w-0">{column.cell(row)}</span>
                  </Cell>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
