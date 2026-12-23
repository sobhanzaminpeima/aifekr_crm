import { House } from 'lucide-react';
import type { ReactNode } from 'react';
import type { UiTranslate } from '@/lib/i18n/translate';

export type NavItem = {
  href: string;
  label: string;
  icon: ReactNode;
  /** How many things wait here for a decision of this person. */
  waiting?: number;
};
/** The first items of the first group are the bar of a phone; everything else is behind «بیشتر». */
export type NavGroup = { label?: string; items: readonly NavItem[] };

/** Places in the bar of a phone, besides «بیشتر». */
export const IN_BAR = 4;

/**
 * The places of the business area. An item is added here together with its page, never before it, so
 * every link works. DESIGN section 3 has the final list and its groups.
 */
export const businessNavigation = (t: UiTranslate): readonly NavGroup[] => [
  { items: [{ href: '/', label: t('ui.nav.today'), icon: <House aria-hidden /> }] },
];
