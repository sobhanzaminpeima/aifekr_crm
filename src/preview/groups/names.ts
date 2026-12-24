import type { groups } from '@/messages/preview';

export const GROUPS = [
  'decisions',
  'talk',
  'customer',
  'stages',
  'order',
  'lists',
  'command',
  'report',
] as const satisfies readonly (keyof typeof groups.names)[];
export const FRAMES = [
  'business',
  'admin',
  'partner',
  'shop',
  'till',
] as const satisfies readonly (keyof typeof groups.frames)[];
export const GROUP_STATES = [
  'normal',
  'long',
  'empty',
  'loading',
  'error',
  'forbidden',
] as const satisfies readonly (keyof typeof groups.states)[];

export type Group = (typeof GROUPS)[number];
export type Frame = (typeof FRAMES)[number];
export type GroupState = (typeof GROUP_STATES)[number];
export const groupHref = (group: Group, state: GroupState = 'normal'): string =>
  `/preview/parts/${group}${state === 'normal' ? '' : `?state=${state}`}`;
