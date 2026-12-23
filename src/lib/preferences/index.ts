import { DEFAULT_LOCALE, LOCALES } from '@/lib/i18n/locale';

/**
 * What a person chose for this browser. The first value is the default. Nothing secret or personal,
 * so scripts may write them. `__Host-` keeps a cookie on this host: aifekr.com neither sees it nor
 * sets it. Browsers accept it on https and on a local address.
 */
export const PREFERENCES = {
  theme: { cookie: '__Host-crm-theme', values: ['light', 'dark', 'system'] },
  locale: {
    cookie: '__Host-crm-locale',
    values: [DEFAULT_LOCALE, ...LOCALES.filter((locale) => locale !== DEFAULT_LOCALE)],
  },
  menu: { cookie: '__Host-crm-menu', values: ['open', 'collapsed'] },
} as const;

type Name = keyof typeof PREFERENCES;
export type Preferences = { [Key in Name]: (typeof PREFERENCES)[Key]['values'][number] };
export type Theme = Preferences['theme'];

/** Unknown values count as not chosen. */
export function preferencesFrom(read: (cookie: string) => string | undefined): Preferences {
  const entries = Object.entries(PREFERENCES).map(([name, { cookie, values }]) => {
    const value = read(cookie);
    return [name, (values as readonly string[]).find((known) => known === value) ?? values[0]];
  });
  return Object.fromEntries(entries) as Preferences;
}

const ONE_YEAR = 365 * 24 * 60 * 60;

/** Only in the browser. The server reads it with the next request. */
export function savePreference<Key extends Name>(name: Key, value: Preferences[Key]) {
  document.cookie = `${PREFERENCES[name].cookie}=${value}; Path=/; Max-Age=${ONE_YEAR}; Secure; SameSite=Lax`;
}
