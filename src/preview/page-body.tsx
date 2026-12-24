'use client';

import type { ReactNode } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { WithState, type LoadState } from '@/components/ui/with-state';
import { useT } from '@/lib/i18n/client';

export type PageBodyProps = {
  title: string;
  /** One line below the title. */
  text?: ReactNode;
  actions?: ReactNode;
  /** The page shows its own title, for example the name of a customer. */
  ownTitle?: boolean;
  /** Shapes in the size of the content. */
  loading?: ReactNode;
  empty?: { title: string; text: string; action?: ReactNode } | false;
  forbidden?: string;
  children: ReactNode;
};

const shapes = (
  <>
    <Skeleton className="h-6 w-1/3" />
    {[1, 2, 3, 4].map((row) => (
      <Skeleton key={row} className="h-14 w-full" />
    ))}
  </>
);

/** A page with its title, or the state in which it is. */
export function PageBody({ state, ...props }: PageBodyProps & { state: LoadState }) {
  const { title, text, actions, ownTitle, loading = shapes, empty, forbidden, children } = props;
  const t = useT();
  const ready = state === 'ready';
  return (
    <div className="grid min-w-0 grid-cols-1 gap-6">
      {!(ownTitle && ready && !empty) && (
        <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="grid min-w-0 gap-1">
            <h1 className="text-xl lg:text-2xl">{title}</h1>
            {ready && !empty && text && <div className="max-w-prose text-secondary">{text}</div>}
          </div>
          {ready && !empty && actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </header>
      )}
      <WithState t={t} state={state} loading={loading} empty={empty} forbidden={forbidden}>
        {children}
      </WithState>
    </div>
  );
}
