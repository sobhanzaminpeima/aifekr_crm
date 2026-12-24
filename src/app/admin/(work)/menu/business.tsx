import {
  Activity,
  Building2,
  Flag,
  Layers,
  ListChecks,
  Megaphone,
  Settings,
  UserRound,
} from 'lucide-react';
import type { AdminEntry } from '.';

/** Customers, the product and the state of the platform. */
export const BUSINESS_MENU: readonly AdminEntry[] = [
  {
    href: '/admin/businesses',
    label: (t) => t('platformBusiness.list.title'),
    icon: <Building2 aria-hidden />,
    group: 'customers',
    action: 'business.view',
  },
  {
    href: '/admin/accounts',
    label: (t) => t('platformBusiness.accounts.title'),
    icon: <UserRound aria-hidden />,
    group: 'customers',
    action: 'account.view',
  },
  {
    href: '/admin/mass',
    label: (t) => t('platformBusiness.mass.title'),
    icon: <ListChecks aria-hidden />,
    group: 'customers',
    action: 'mass.stop',
  },
  {
    href: '/admin/plans',
    label: (t) => t('platformBusiness.plans.title'),
    icon: <Layers aria-hidden />,
    group: 'product',
    action: 'plan.view',
  },
  {
    href: '/admin/flags',
    label: (t) => t('platformBusiness.flags.title'),
    icon: <Flag aria-hidden />,
    group: 'product',
    action: 'flag.view',
  },
  {
    href: '/admin/announcements',
    label: (t) => t('platformBusiness.announce.title'),
    icon: <Megaphone aria-hidden />,
    group: 'product',
    action: 'announcement.view',
  },
  {
    href: '/admin/settings',
    label: (t) => t('platformBusiness.settings.title'),
    icon: <Settings aria-hidden />,
    group: 'platform',
    action: 'setting.view',
  },
  {
    href: '/admin/health',
    label: (t) => t('platformBusiness.health.title'),
    icon: <Activity aria-hidden />,
    group: 'platform',
    action: 'health.view',
  },
];
