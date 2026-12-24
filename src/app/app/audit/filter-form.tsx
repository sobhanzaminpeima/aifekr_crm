import type { ReactNode } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';

type FilterFormProps = {
  /** The page itself: the filters stand in its address, so that they can be kept and sent on. */
  action: string;
  label: string;
  show: string;
  clear: string;
  isFiltered: boolean;
  children: ReactNode;
};

/** Works without any code in the browser. A new filter starts at the first page again. */
export const FilterForm = (props: FilterFormProps) => {
  const { action, label, show, clear, isFiltered, children } = props;
  return (
    <form method="get" action={action} role="search" aria-label={label} className="grid gap-4">
      <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="secondary">
          {show}
        </Button>
        {isFiltered && (
          <ButtonLink href={action} variant="quiet">
            {clear}
          </ButtonLink>
        )}
      </div>
    </form>
  );
};

/** The address of the page with these values; what is missing or empty is left out. */
export function addressWith(page: string, values: Record<string, string | undefined>): string {
  const filled = Object.entries(values).filter((pair): pair is [string, string] => !!pair[1]);
  return filled.length ? `${page}?${new URLSearchParams(filled)}` : page;
}
