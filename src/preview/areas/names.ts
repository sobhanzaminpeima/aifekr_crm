import type { areas } from '@/messages/preview';

export type Place = keyof typeof areas.places;
export type State = keyof typeof areas.states;

const ALL = ['normal', 'busy', 'empty', 'loading', 'error', 'forbidden'] as const;

/** Every page of the areas beside the business, and the states that mean something there. */
export const PLACES: Readonly<Record<Place, { path: string; states: readonly State[] }>> = {
  admin: { path: '/preview/admin/home', states: ALL },
  models: {
    path: '/preview/admin/models',
    states: ['normal', 'down', 'empty', 'loading', 'error', 'forbidden'],
  },
  partner: {
    path: '/preview/partner/home',
    states: ['normal', 'busy', 'owing', 'empty', 'loading', 'error', 'forbidden'],
  },
  brand: { path: '/preview/partner/brand', states: ['normal', 'loading', 'error', 'forbidden'] },
  // A buyer has no role, so nothing is forbidden in the shop.
  shop: { path: '/preview/shop/list', states: ['normal', 'busy', 'empty', 'loading', 'error'] },
  product: { path: '/preview/shop/ava', states: ['normal', 'busy', 'sold', 'loading', 'error'] },
  cart: { path: '/preview/shop/cart', states: ['normal', 'empty', 'loading', 'error'] },
  till: {
    path: '/preview/till',
    states: ['normal', 'busy', 'offline', 'empty', 'loading', 'error', 'forbidden'],
  },
  signin: {
    path: '/preview/start/signin',
    states: ['normal', 'code', 'wrong', 'blocked', 'loading', 'error'],
  },
  setup: { path: '/preview/start/setup', states: ['normal', 'resume', 'loading', 'error'] },
  design: { path: '/preview/design', states: ['normal'] },
};
export const PLACE_NAMES = Object.keys(PLACES) as readonly Place[];

export const ADMIN_SCREENS = ['home', 'models'] as const;
export const PARTNER_SCREENS = ['home', 'brand'] as const;
export const START_SCREENS = ['signin', 'setup'] as const;

export const hrefOf = (place: Place, state: State = 'normal'): string =>
  `${PLACES[place].path}${state === 'normal' ? '' : `?state=${state}`}`;

/** The page of an address. Every product of the shop is the same page. */
export function placeOf(path: string): Place {
  const exact = PLACE_NAMES.find((place) => PLACES[place].path === path);
  return exact ?? (path.startsWith('/preview/shop/') ? 'product' : 'admin');
}
