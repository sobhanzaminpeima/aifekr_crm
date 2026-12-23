'use client';

import { LayoutGrid } from 'lucide-react';
import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { business } from '@/messages/preview';
import { hrefOf, statesOf, TRADES, type State, type Trade } from './names';
import { useBusiness } from './store';

const text = business.tools;
const select =
  'h-9 min-w-0 flex-1 rounded-sm border border-field-border bg-surface-1 px-2 text-sm sm:max-w-52';

/** The tools of the preview, not a part of the product: another state, another industry. */
export function Tools() {
  const router = useRouter();
  const { here, state, trade, screen } = useBusiness();
  return (
    <div
      role="group"
      aria-label={text.label}
      className="flex items-center gap-2 border-b border-field-border bg-surface-3 px-2 text-sm lg:px-6"
    >
      <NextLink
        href="/preview"
        aria-label={text.back}
        title={text.back}
        className="grid size-control shrink-0 place-items-center rounded-sm"
      >
        <LayoutGrid aria-hidden className="size-5" />
      </NextLink>
      <select
        aria-label={text.trade}
        value={trade}
        // The people of one business are not in the other, so an open one is closed.
        onChange={(event) =>
          router.push(hrefOf({ screen, state, trade: event.target.value as Trade }))
        }
        className={select}
      >
        {TRADES.map((one) => (
          <option key={one} value={one}>
            {business.trades[one]}
          </option>
        ))}
      </select>
      <select
        aria-label={text.state}
        value={state}
        onChange={(event) =>
          router.replace(hrefOf({ ...here, state: event.target.value as State }))
        }
        className={select}
      >
        {statesOf(screen).map((one) => (
          <option key={one} value={one}>
            {business.states[one]}
          </option>
        ))}
      </select>
    </div>
  );
}
