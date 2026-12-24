/** The look that menus and lists share. */
export const popupClass =
  'max-w-(--available-width) rounded-md border border-border bg-surface-1 p-1 shadow-float transition-opacity data-starting-style:opacity-0 data-ending-style:opacity-0';

/**
 * The usual focus mark, inside the item because the list cuts off what is outside. In a list with a
 * search field the focus stays in the field, so the mark follows `data-highlighted`.
 */
export const itemClass =
  'flex min-h-control cursor-pointer items-center gap-3 rounded-sm px-3 py-2 text-sm -outline-offset-2 select-none data-highlighted:bg-surface-2 data-highlighted:outline-2 data-highlighted:outline-accent data-disabled:cursor-not-allowed data-disabled:text-muted';
