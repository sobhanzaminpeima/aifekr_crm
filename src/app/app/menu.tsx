import { isForPilot } from '@/lib/developer';
import {
  CalendarCheck,
  Columns3,
  FileSignature,
  FileText,
  House,
  Package,
  ReceiptText,
  ShoppingBag,
  UsersRound,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { NavGroup } from '@/components/shell/navigation';
import { allows, type Action } from '@/lib/access';
import type { Member } from '@/lib/accounts/server';
import type { ModuleName } from '@/lib/business/modules';
import type { Translate } from '@/lib/i18n/translate';
import { SETTINGS_MENU } from './settings/menu';
import { STAFF_MENU } from './staff/menu';
import { SUPPORT_MENU } from './support-access/menu';

/** One place in the menu of the business area. Add it together with its page, never before it. */
export type MenuEntry = {
  href: `/app/${string}`;
  label: (t: Translate) => string;
  icon: ReactNode;
  group: 'main' | 'team' | 'settings';
  /** Who may not do this does not see the entry. The service behind the page asks again. */
  action: Action;
  /** Is this module off, the entry is not there. */
  module?: ModuleName;
};

/** Each area has its own list beside its pages, in the order of the menu. */
const ENTRIES: readonly MenuEntry[] = [
  {
    href: '/app/customers',
    group: 'main',
    label: (t) => t('crm.customers'),
    icon: <UsersRound aria-hidden />,
    action: 'customer.view',
  },
  {
    href: '/app/deals',
    group: 'main',
    label: (t) => t('crm.deals'),
    icon: <Columns3 aria-hidden />,
    action: 'deal.view',
  },
  {
    href: '/app/tasks',
    group: 'main',
    label: (t) => t('crm.tasks'),
    icon: <CalendarCheck aria-hidden />,
    action: 'task.view',
  },
  {
    href: '/app/orders',
    group: 'main',
    label: (t) => t('shop.orders.title'),
    icon: <ShoppingBag aria-hidden />,
    action: 'order.view',
    module: 'shop',
  },
  {
    href: '/app/products',
    group: 'main',
    label: (t) => t('shop.products'),
    icon: <Package aria-hidden />,
    action: 'product.view',
    module: 'shop',
  },
  {
    href: '/app/quotes',
    group: 'main',
    label: (t) => t('invoice.quote.title'),
    icon: <FileText aria-hidden />,
    action: 'quote.view',
    module: 'invoices',
  },
  {
    href: '/app/invoices',
    group: 'main',
    label: (t) => t('invoice.menu'),
    icon: <ReceiptText aria-hidden />,
    action: 'invoice.view',
    module: 'invoices',
  },
  {
    href: '/app/contracts',
    group: 'main',
    label: (t) => t('invoice.contract.title'),
    icon: <FileSignature aria-hidden />,
    action: 'contract.view',
    module: 'invoices',
  },
  ...STAFF_MENU,
  ...SETTINGS_MENU,
  ...SUPPORT_MENU,
];
const GROUPS = ['team', 'settings'] as const;

/** The menu of this member: only what this person may see and what is on. No empty groups. */
export function menuOf(
  t: Translate,
  { access, modules }: Pick<Member, 'access' | 'modules'>,
  entries = ENTRIES,
): NavGroup[] {
  const seen = entries.filter(
    ({ action, module }) => allows(access, action) && (!module || modules.has(module)),
  );
  const groups = GROUPS.map((group) => ({
    label: t(`ui.nav.${group}`),
    items: seen
      .filter((entry) => entry.group === group)
      .map(({ href, label, icon }) => ({ href, label: label(t), icon })),
  }));
  return [
    {
      items: [
        { href: '/app', label: t('ui.nav.today'), icon: <House aria-hidden /> },
        ...seen
          .filter((entry) => entry.group === 'main' && isForPilot())
          .map(({ href, label, icon }) => ({ href, label: label(t), icon })),
      ],
    },
    ...groups.filter(({ items }) => items.length > 0),
  ];
}
