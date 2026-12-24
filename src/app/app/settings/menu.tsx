import { Blocks, MapPin, ReceiptText, Store } from 'lucide-react';
import type { MenuEntry } from '../menu';

/** The entries of business, branches, modules and plan. */
export const SETTINGS_MENU: readonly MenuEntry[] = [
  {
    href: '/app/settings/business',
    label: (t) => t('business.menu.business'),
    icon: <Store aria-hidden />,
    group: 'settings',
    action: 'business.edit',
  },
  {
    href: '/app/settings/branches',
    label: (t) => t('business.menu.branches'),
    icon: <MapPin aria-hidden />,
    group: 'settings',
    action: 'branch.view',
    module: 'branches',
  },
  {
    href: '/app/settings/modules',
    label: (t) => t('business.menu.modules'),
    icon: <Blocks aria-hidden />,
    group: 'settings',
    action: 'module.switch',
  },
  {
    href: '/app/settings/plan',
    label: (t) => t('business.menu.plan'),
    icon: <ReceiptText aria-hidden />,
    group: 'settings',
    action: 'subscription.view',
  },
];
