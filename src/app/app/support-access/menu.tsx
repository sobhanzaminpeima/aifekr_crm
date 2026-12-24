import { History, LifeBuoy } from 'lucide-react';
import type { MenuEntry } from '../menu';

/** The entries of support access and the audit log. */
export const SUPPORT_MENU: readonly MenuEntry[] = [
  {
    href: '/app/support-access',
    label: (t) => t('support.menu.access'),
    icon: <LifeBuoy aria-hidden />,
    group: 'settings',
    // Who reads the log may also read who of us was here. Only an owner decides on the page.
    action: 'audit.view',
  },
  {
    href: '/app/audit',
    label: (t) => t('support.menu.audit'),
    icon: <History aria-hidden />,
    group: 'settings',
    action: 'audit.view',
  },
];
