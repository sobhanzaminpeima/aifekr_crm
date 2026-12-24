'use client';

import { useState } from 'react';
import { useShop } from './use-shop';
import { useView } from './view-context';

/** The slip of the address, or the one that waited first when the page opened, and its neighbours. */
export function useChosenSlip() {
  const { slip: wanted } = useView();
  const { slips, waitingSlips } = useShop();
  // An answered slip stays on the screen with its result until the owner goes on.
  const [first] = useState(waitingSlips[0]?.id);
  const chosen =
    slips.find(({ id }) => id === wanted) ?? slips.find(({ id }) => id === first) ?? slips[0];
  const at = chosen ? slips.indexOf(chosen) : -1;
  return { chosen, at, previous: slips[at - 1], next: slips[at + 1], count: slips.length };
}

/** The conversation of the address. In a wide window the first one is open without a choice. */
export function useChosenTalk() {
  const { talk: wanted } = useView();
  const { talks } = useShop();
  const chosen = talks.find(({ id }) => id === wanted);
  return { chosen: chosen ?? talks[0], isOpen: chosen !== undefined };
}
