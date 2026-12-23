'use client';

import { useRouter } from 'next/navigation';
import { business } from '@/messages/preview';
import { ToolBar } from '../tool-bar';
import { hrefOf, statesOf, TRADES, type State, type Trade } from './names';
import { useBusiness } from './store';

const text = business.tools;

/** Another state, another industry. */
export function Tools() {
  const router = useRouter();
  const { here, state, trade, screen } = useBusiness();
  return (
    <ToolBar
      {...text}
      choices={[
        {
          label: text.trade,
          value: trade,
          options: TRADES.map((value) => ({ value, label: business.trades[value] })),
          // The people of one business are not in the other, so an open one is closed.
          onChange: (value) => router.push(hrefOf({ screen, state, trade: value as Trade })),
        },
        {
          label: text.state,
          value: state,
          options: statesOf(screen).map((value) => ({ value, label: business.states[value] })),
          onChange: (value) => router.replace(hrefOf({ ...here, state: value as State })),
        },
      ]}
    />
  );
}
