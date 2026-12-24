'use client';

import { toLatinDigits } from '@/lib/text/digits';
import { purchase, shopIn, type Talk } from './data';
import { useView } from './view-context';
import { useWork } from './work';

/** The invented shop together with what the visitor has already decided and answered. */
export function useShop() {
  const { state } = useView();
  const work = useWork();
  const shop = shopIn(state);
  const isMine = (talk: Talk) => work.mine[talk.id] ?? false;
  const turnOf = (talk: Talk): Talk['turn'] => {
    if (work.replies[talk.id]) return 'done';
    return isMine(talk) ? 'you' : talk.turn;
  };
  const decided = Object.keys(work.decisions).filter((id) => work.decisions[id]);
  return {
    ...shop,
    offline: state === 'offline',
    turnOf,
    isMine,
    waitingTalks: shop.talks.filter((talk) => turnOf(talk) === 'you'),
    waitingSlips: shop.slips.filter((slip) => !work.decisions[slip.id]),
    /** The answer that was given last. */
    latest: shop.slips.find((slip) => slip.id === decided.at(-1)),
  };
}

/** The pieces to buy, also while the owner is typing something else. */
export const piecesOf = (edit: string | undefined): number => {
  const count = edit === undefined ? purchase.count : Number(toLatinDigits(edit));
  return Number.isInteger(count) && count > 0 && count < 1000 ? count : purchase.count;
};
