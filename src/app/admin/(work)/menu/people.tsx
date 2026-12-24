import { CircleUserRound, ClipboardCheck, UsersRound } from 'lucide-react';
import type { AdminEntry } from '.';

/** Our own people, what waits for a second person, and the own account. */
export const PEOPLE_MENU: readonly AdminEntry[] = [
  {
    href: '/admin/staff',
    label: (t) => t('platformPeople.staff.title'),
    icon: <UsersRound aria-hidden />,
    group: 'platform',
    action: 'staff.view',
  },
  {
    href: '/admin/approvals',
    label: (t) => t('platformPeople.approvals.title'),
    icon: <ClipboardCheck aria-hidden />,
    group: 'platform',
    action: 'approval.view',
  },
  {
    href: '/admin/me',
    label: (t) => t('platformPeople.me.title'),
    icon: <CircleUserRound aria-hidden />,
    group: 'platform',
    // An action that every role has: everybody has an own account.
    action: 'approval.view',
  },
];
