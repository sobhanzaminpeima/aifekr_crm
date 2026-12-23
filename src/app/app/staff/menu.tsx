import { IdCard, Users } from 'lucide-react';
import type { MenuEntry } from '../menu';

/** The entries of staff and roles. */
export const STAFF_MENU: readonly MenuEntry[] = [
  {
    href: '/app/staff',
    label: (t) => t('staff.menu.staff'),
    icon: <Users aria-hidden />,
    group: 'team',
    action: 'staff.view',
  },
  {
    href: '/app/roles',
    label: (t) => t('staff.menu.roles'),
    icon: <IdCard aria-hidden />,
    group: 'team',
    action: 'role.edit',
  },
];
