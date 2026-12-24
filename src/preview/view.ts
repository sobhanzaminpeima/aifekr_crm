import type { words } from '@/messages/preview';

export const DIRECTIONS = ['a', 'b', 'c'] as const;
export const SCREENS = ['home', 'messages', 'approval'] as const;
export type Direction = (typeof DIRECTIONS)[number];
export type Screen = (typeof SCREENS)[number];
export type State = keyof typeof words.states;

/** The states of DESIGN section 7, on the screens where they mean something. */
const COMMON = ['normal', 'many', 'long', 'empty', 'loading', 'error', 'offline'] as const;
export const statesOf = (screen: Screen): readonly State[] => {
  if (screen === 'home') return COMMON;
  return screen === 'messages' ? [...COMMON, 'forbidden', 'off'] : [...COMMON, 'forbidden'];
};

export function isOneOf<Value extends string>(
  all: readonly Value[],
  value: string | null | undefined,
): value is Value {
  return (all as readonly (string | null | undefined)[]).includes(value);
}

/** Everything that decides what a prototype shows. It lives in the address. */
export type View = {
  direction: Direction;
  screen: Screen;
  state: State;
  /** Shows the phone layout also in a wide window. */
  size: 'window' | 'phone';
  talk?: string;
  slip?: string;
};

export function hrefOf({ direction, screen, state, size, talk, slip }: View): string {
  const query = new URLSearchParams();
  if (state !== 'normal') query.set('state', state);
  if (size === 'phone') query.set('size', size);
  if (talk && screen === 'messages') query.set('talk', talk);
  if (slip && screen === 'approval') query.set('slip', slip);
  const text = query.toString();
  return `/preview/${direction}/${screen}${text && `?${text}`}`;
}
