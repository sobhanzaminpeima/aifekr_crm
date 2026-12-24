'use client';

import {
  Cable,
  Shapes,
  ChartColumn,
  House,
  MessagesSquare,
  Package,
  Shirt,
  SquareKanban,
  Stamp,
  Users,
  UserRoundCog,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { NavGroup, NavItem } from '@/components/shell/navigation';
import { WorkFrame } from '@/components/shell/work-frame';
import { useT } from '@/lib/i18n/client';
import type { Preferences } from '@/lib/preferences';
import { business } from '@/messages/preview';
import { Command } from './command';
import { isOn, type Screen } from './names';
import { BusinessProvider, useBusiness } from './store';
import { Tools } from './tools';

const icons: Record<Screen, LucideIcon> = {
  home: House,
  messages: MessagesSquare,
  approvals: Stamp,
  customers: Users,
  pipeline: SquareKanban,
  orders: Package,
  products: Shirt,
  agents: Shapes,
  staff: UserRoundCog,
  report: ChartColumn,
  channels: Cable,
};
const { groups } = business;
const menu: readonly { label: string; screens: readonly Screen[] }[] = [
  { label: groups.work, screens: ['home', 'messages', 'approvals', 'customers'] },
  { label: groups.sales, screens: ['pipeline', 'orders', 'products'] },
  { label: groups.money, screens: ['report'] },
  { label: groups.team, screens: ['agents', 'staff', 'channels'] },
];

type AppProps = { preferences: Pick<Preferences, 'menu' | 'theme'>; children: ReactNode };

/** The frame stays while going from page to page, and so does everything that has been done. */
export const BusinessApp = (props: AppProps) => (
  <BusinessProvider>
    <Frame {...props} />
  </BusinessProvider>
);

function Frame({ preferences, children }: AppProps) {
  const t = useT();
  const shop = useBusiness();
  const { name, branch, screen, trade, words, to } = shop;
  const waiting: Partial<Record<Screen, number>> = {
    messages: shop.waitingTalks.length,
    approvals: shop.waitingSlips.length,
  };
  const itemOf = (place: Screen): NavItem => {
    const Icon = icons[place];
    return {
      href: to(place),
      label: place === 'customers' ? words.many : business.screens[place],
      icon: <Icon aria-hidden />,
      waiting: waiting[place],
    };
  };
  const navigation: NavGroup[] = menu
    .map(({ label, screens }) => ({
      label,
      items: screens.filter((one) => isOn(one, trade)).map(itemOf),
    }))
    .filter(({ items }) => items.length > 0);
  return (
    <WorkFrame
      t={t}
      area="business"
      place={{ name, detail: branch, href: to('home') }}
      groups={navigation}
      preferences={preferences}
      languages={t.locale !== 'fa'}
      // On a phone it says its name only on the first page; elsewhere the icon is known by then.
      command={<Command labelled={screen === 'home'} />}
      banner={<Tools />}
      fill={screen === 'messages'}
      wide={screen === 'pipeline'}
    >
      {children}
    </WorkFrame>
  );
}
