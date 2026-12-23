'use client';

import { ChevronLeft, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import { useAct } from '@/components/ui/use-act';
import { chooseBusiness } from '../actions';

type Business = { id: string; name: string; detail: string; isOpen: boolean };

export function BusinessList({ next, businesses }: { next: string; businesses: Business[] }) {
  const { act, busy, problem } = useAct();
  const [chosen, setChosen] = useState<string>();

  function choose(id: string) {
    if (busy) return;
    setChosen(id);
    const data = new FormData();
    data.set('businessId', id);
    act(async () => (await chooseBusiness(next, data)).message);
  }

  return (
    <div className="grid gap-5">
      <div role="alert" className="empty:hidden">
        {problem && (
          <p className="rounded-md bg-danger-soft px-4 py-3 text-sm text-danger">{problem}</p>
        )}
      </div>
      <ul className="divide-y divide-border border-y border-border">
        {businesses.map(({ id, name, detail, isOpen }) => {
          const words = (
            <span className="min-w-0 grow">
              <span className="block text-md font-medium wrap-anywhere">{name}</span>
              <span className="block text-sm text-secondary">{detail}</span>
            </span>
          );
          return (
            <li key={id}>
              {isOpen ? (
                <button
                  type="button"
                  aria-disabled={busy || undefined}
                  aria-busy={(busy && chosen === id) || undefined}
                  onClick={() => choose(id)}
                  className="flex min-h-16 w-full items-center gap-3 py-2 text-start hover:text-accent"
                >
                  {words}
                  {busy && chosen === id ? (
                    <LoaderCircle
                      aria-hidden
                      className="size-5 shrink-0 animate-spin motion-reduce:animate-none"
                    />
                  ) : (
                    <ChevronLeft
                      aria-hidden
                      className="size-5 shrink-0 text-muted ltr:-scale-x-100"
                    />
                  )}
                </button>
              ) : (
                // Only to be read: the business is closed for everybody at the moment.
                <div className="flex min-h-16 items-center py-2 text-secondary">{words}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
