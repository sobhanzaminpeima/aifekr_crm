import {
  Building2,
  FileSignature,
  MessagesSquare,
  Palette,
  UsersRound,
  WalletCards,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { NavGroup } from '@/components/shell/navigation';
import type { PartnerRole } from '@/lib/db';
import type { Translate } from '@/lib/i18n/translate';
import { mayPartner, type PartnerAction } from '@/lib/resellers/roles';

type Entry = {
  href: `/partner${string}`;
  label: (t: Translate, unread: number) => string;
  icon: ReactNode;
  /** Who may not do this does not see the entry. The service behind the page asks again. */
  action: PartnerAction;
};
/** Add a place together with its page, never before it. */
const ENTRIES: readonly Entry[] = [
  {
    href: '/partner',
    label: (t) => t('partner.nav.businesses'),
    icon: <Building2 aria-hidden />,
    action: 'business.view',
  },
  {
    href: '/partner/money',
    label: (t) => t('partner.nav.money'),
    icon: <WalletCards aria-hidden />,
    action: 'money.view',
  },
  {
    href: '/partner/messages',
    label: (t, unread) =>
      unread > 0 ? t('partner.nav.unread', { count: unread }) : t('partner.nav.messages'),
    icon: <MessagesSquare aria-hidden />,
    action: 'message.use',
  },
  {
    href: '/partner/brand',
    label: (t) => t('partner.nav.brand'),
    icon: <Palette aria-hidden />,
    action: 'brand.edit',
  },
  {
    href: '/partner/people',
    label: (t) => t('partner.nav.people'),
    icon: <UsersRound aria-hidden />,
    action: 'staff.view',
  },
  {
    href: '/partner/terms',
    label: (t) => t('partner.nav.terms'),
    icon: <FileSignature aria-hidden />,
    action: 'terms.view',
  },
];

export const partnerMenu = (t: Translate, role: PartnerRole, unread: number): NavGroup[] => [
  {
    items: ENTRIES.filter(({ action }) => mayPartner(role, action)).map(
      ({ href, label, icon }) => ({ href, label: label(t, unread), icon }),
    ),
  },
];
