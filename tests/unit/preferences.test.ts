import { expect, it } from 'vitest';
import { showcaseIsOpen } from '@/app/(app)/showcase/rule';
import { preferencesFrom } from '@/lib/preferences';

it('is light and Persian without a choice, or with an unknown one', () => {
  const defaults = { theme: 'light', locale: 'fa', menu: 'open' };
  expect(preferencesFrom(() => undefined)).toEqual(defaults);
  expect(preferencesFrom(() => '"><script>')).toEqual(defaults);
});

it('reads the choices from host-only cookies', () => {
  const cookies: Record<string, string> = {
    '__Host-crm-theme': 'system',
    '__Host-crm-locale': 'en',
    '__Host-crm-menu': 'collapsed',
  };
  expect(preferencesFrom((name) => cookies[name])).toEqual({
    theme: 'system',
    locale: 'en',
    menu: 'collapsed',
  });
});

it('opens the showcase only in development or when the server asks for it', () => {
  expect(showcaseIsOpen({ NODE_ENV: 'production' })).toBe(false);
  expect(showcaseIsOpen({})).toBe(false);
  expect(showcaseIsOpen({ NODE_ENV: 'production', CRM_SHOWCASE: '' })).toBe(false);
  expect(showcaseIsOpen({ NODE_ENV: 'production', CRM_SHOWCASE: 'on' })).toBe(true);
  expect(showcaseIsOpen({ NODE_ENV: 'development' })).toBe(true);
});
