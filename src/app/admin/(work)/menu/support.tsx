import { History, LifeBuoy, ShieldCheck } from 'lucide-react';
import type { AdminEntry } from '.';

/** The entries of support access, security and the audit search. */
export const SUPPORT_MENU: readonly AdminEntry[] = [
  {
    href: '/admin/support',
    label: (t) => t('platformSupport.menu.support'),
    icon: <LifeBuoy aria-hidden />,
    group: 'customers',
    action: 'support.view',
  },
  {
    href: '/admin/security',
    label: (t) => t('platformSupport.menu.security'),
    icon: <ShieldCheck aria-hidden />,
    group: 'platform',
    action: 'security.view',
  },
  {
    href: '/admin/audit',
    label: (t) => t('platformSupport.menu.audit'),
    icon: <History aria-hidden />,
    group: 'platform',
    action: 'audit.view',
  },
];
