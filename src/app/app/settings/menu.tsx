import {
  Banknote,
  Blocks,
  Handshake,
  MapPin,
  MessagesSquare,
  Plug,
  ReceiptText,
  ShoppingBag,
  Store,
} from 'lucide-react';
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
    href: '/app/settings/shop',
    label: (t) => t('shop.setting.title'),
    icon: <ShoppingBag aria-hidden />,
    group: 'settings',
    action: 'price.change',
    module: 'shop',
  },
  {
    href: '/app/settings/money',
    label: (t) => t('invoice.setting.title'),
    icon: <Banknote aria-hidden />,
    group: 'settings',
    action: 'business.edit',
    module: 'invoices',
  },
  {
    href: '/app/settings/api',
    label: (t) => t('connect.title'),
    icon: <Plug aria-hidden />,
    group: 'settings',
    action: 'api_key.edit',
    isPilot: true,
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
  {
    href: '/app/settings/provider',
    label: (t) => t('provider.title'),
    icon: <Handshake aria-hidden />,
    group: 'settings',
    action: 'subscription.view',
  },
  {
    href: '/app/settings/messages',
    label: (t) => t('provider.messages.title'),
    icon: <MessagesSquare aria-hidden />,
    group: 'settings',
    action: 'subscription.view',
  },
];
