import { Bell, MonitorSmartphone, UserRoundCog } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Translate } from '@/lib/i18n/translate';

/** A place in the menu of the person, before "another business" and "sign out". For everybody. */
export type AccountEntry = {
  href: `/app/account${string}`;
  /** `unread`: how many alerts the person has not read. */
  label: (t: Translate, unread: number) => string;
  icon: ReactNode;
};

/** The entries of the own account. Add one together with its page, never before it. */
export const ACCOUNT_MENU: readonly AccountEntry[] = [
  {
    href: '/app/account',
    label: (t) => t('security.account.title'),
    icon: <UserRoundCog aria-hidden />,
  },
  {
    href: '/app/account/sessions',
    label: (t) => t('security.sessions.title'),
    icon: <MonitorSmartphone aria-hidden />,
  },
  {
    href: '/app/account/alerts',
    label: (t, unread) =>
      unread > 0 ? t('security.menu.news', { count: unread }) : t('security.news.title'),
    icon: <Bell aria-hidden />,
  },
];
