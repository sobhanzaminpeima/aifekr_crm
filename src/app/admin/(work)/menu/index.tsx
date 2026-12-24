import { House } from 'lucide-react';
import type { ReactNode } from 'react';
import type { NavGroup } from '@/components/shell/navigation';
import type { Translate } from '@/lib/i18n/translate';
import { mayPlatform, type PlatformAction } from '@/lib/platform/actions';
import { BUSINESS_MENU } from './business';
import { PEOPLE_MENU } from './people';
import { SUPPORT_MENU } from './support';

/** One place in the menu of /admin. Add it together with its page, never before it. */
export type AdminEntry = {
  href: `/admin/${string}`;
  label: (t: Translate) => string;
  icon: ReactNode;
  group: AdminGroup;
  /** Who may not do this does not see the entry. The service behind the page asks again. */
  action: PlatformAction;
};
const GROUPS = ['customers', 'product', 'platform'] as const;
export type AdminGroup = (typeof GROUPS)[number];

export const ADMIN_ENTRIES: readonly AdminEntry[] = [
  ...BUSINESS_MENU,
  ...SUPPORT_MENU,
  ...PEOPLE_MENU,
];

/** The menu of this person. No empty groups. */
export function adminMenuOf(t: Translate, role: string, entries = ADMIN_ENTRIES): NavGroup[] {
  const seen = entries.filter(({ action }) => mayPlatform(role, action));
  const groups = GROUPS.map((group) => ({
    label: t(`platform.nav.${group}`),
    items: seen
      .filter((entry) => entry.group === group)
      .map(({ href, label, icon }) => ({ href, label: label(t), icon })),
  }));
  return [
    { items: [{ href: '/admin', label: t('platform.nav.home'), icon: <House aria-hidden /> }] },
    ...groups.filter(({ items }) => items.length > 0),
  ];
}
