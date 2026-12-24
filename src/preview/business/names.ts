import type { business } from '@/messages/preview';

export const TRADES = ['shop', 'clinic', 'law'] as const satisfies readonly Trade[];
export type Trade = keyof typeof business.trades;

export const STATES = [
  'normal',
  'busy',
  'empty',
  'loading',
  'error',
  'forbidden',
] as const satisfies readonly State[];
export type State = keyof typeof business.states;

export const SCREENS = [
  'home',
  'messages',
  'approvals',
  'customers',
  'pipeline',
  'orders',
  'products',
  'agents',
  'staff',
  'report',
  'channels',
] as const;
export type Screen = (typeof SCREENS)[number];

/** Only the shop has these modules. For the others they are off, and absent from the menu. */
const SHOP_ONLY: readonly Screen[] = ['pipeline', 'orders', 'products', 'report'];
export const isOn = (screen: Screen, trade: Trade): boolean =>
  trade === 'shop' || !SHOP_ONLY.includes(screen);

/** Everybody may open the first page, so it has no state without permission. */
export const statesOf = (screen: Screen): readonly State[] =>
  screen === 'home' ? STATES.filter((state) => state !== 'forbidden') : STATES;

export type Address = {
  screen: Screen;
  /** The customer, conversation, order, slip or agent that is open. */
  id?: string;
  state?: State;
  trade?: Trade;
  /** The customer that a new order is for. */
  person?: string;
};

export function hrefOf({ screen, id, state, trade, person }: Address): string {
  const query = new URLSearchParams();
  if (person) query.set('person', person);
  if (trade && trade !== 'shop') query.set('trade', trade);
  if (state && state !== 'normal') query.set('state', state);
  const text = query.toString();
  return `/preview/business/${screen}${id ? `/${id}` : ''}${text && `?${text}`}`;
}

/** One address of every page, for the tests. */
export const PAGES: readonly Address[] = [
  ...SCREENS.map((screen) => ({ screen })),
  { screen: 'messages', id: 'maryam' },
  { screen: 'approvals', id: 'coupon' },
  { screen: 'customers', id: 'maryam' },
  { screen: 'orders', id: 'new' },
  { screen: 'orders', id: 'new', person: 'sara' },
  { screen: 'orders', id: 'SH-1204' },
  { screen: 'agents', id: 'responder' },
  ...(['clinic', 'law'] as const).flatMap((trade) =>
    (['home', 'messages', 'approvals', 'customers', 'agents'] as const).map((screen) => ({
      screen,
      trade,
    })),
  ),
  { screen: 'customers', id: 'samira', trade: 'clinic' },
  { screen: 'customers', id: 'naser', trade: 'law' },
];
