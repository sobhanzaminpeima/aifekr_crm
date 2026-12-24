'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { LoadState } from '@/components/ui/with-state';
import { areas } from '@/messages/preview';
import { isOneOf } from '../view';
import { hrefOf, placeOf, PLACES, type State } from './names';

/** The page that is open and the state that the visitor has chosen. Both live in the address. */
export function usePlace() {
  const router = useRouter();
  const path = usePathname();
  const wanted = useSearchParams().get('state');
  const place = placeOf(path);
  const state: State = isOneOf(PLACES[place].states, wanted) ? wanted : 'normal';
  const load: LoadState =
    state === 'loading' || state === 'forbidden'
      ? state
      : state === 'error'
        ? { problem: areas.problem, onRetry: () => router.replace(path) }
        : 'ready';
  return { place, state, load, hrefOf };
}
