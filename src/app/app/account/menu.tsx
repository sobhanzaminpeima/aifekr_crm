import type { ReactNode } from 'react';
import type { Translate } from '@/lib/i18n/translate';

/** A place in the menu of the person, before "another business" and "sign out". For everybody. */
export type AccountEntry = {
  href: `/app/account${string}`;
  label: (t: Translate) => string;
  icon: ReactNode;
};

/** The entries of the own account. Add one together with its page, never before it. */
export const ACCOUNT_MENU: readonly AccountEntry[] = [];
