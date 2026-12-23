'use client';

import { Package, SquareArrowOutUpLeft, Stamp, UserRound } from 'lucide-react';
import { CommandBox, type CommandGroup } from '@/components/command/command-box';
import { useToast } from '@/components/ui/toast';
import { searchText } from '@/lib/text/normalize';
import { business } from '@/messages/preview';
import { isOn, SCREENS } from './names';
import { useBusiness, type Business } from './store';

const text = business.command;
const MOST = 5;

function findIn(shop: Business, words: string): CommandGroup[] {
  const { to, persons, waitingSlips, orders, nameOf, trade } = shop;
  const wanted = searchText(words);
  const fits = (...texts: string[]) => texts.some((one) => searchText(one).includes(wanted));
  const labelOf = (screen: (typeof SCREENS)[number]) =>
    screen === 'customers' ? shop.words.many : business.screens[screen];
  return [
    {
      label: shop.words.many,
      items: persons
        .filter(({ name, city }) => fits(name, city))
        .slice(0, MOST)
        .map((one) => ({
          id: `person ${one.id}`,
          label: one.name,
          detail: one.next?.text,
          icon: <UserRound aria-hidden />,
          href: to('customers', one.id),
        })),
    },
    {
      label: business.approvals.list,
      items: waitingSlips
        .filter(({ topic, ask }) => fits(topic, ask))
        .slice(0, MOST)
        .map((slip) => ({
          id: `slip ${slip.id}`,
          label: slip.topic,
          icon: <Stamp aria-hidden />,
          href: to('approvals', slip.id),
        })),
    },
    {
      label: text.orders,
      items: orders
        .filter(({ code, person }) => fits(code, nameOf(person)))
        .slice(0, MOST)
        .map(({ code, person }) => ({
          id: `order ${code}`,
          label: code,
          detail: nameOf(person),
          icon: <Package aria-hidden />,
          href: to('orders', code),
        })),
    },
    {
      label: text.places,
      items: SCREENS.filter((screen) => isOn(screen, trade) && fits(labelOf(screen))).map(
        (screen) => ({
          id: `place ${screen}`,
          label: labelOf(screen),
          icon: <SquareArrowOutUpLeft aria-hidden className="ltr:-scale-x-100" />,
          href: to(screen),
        }),
      ),
    },
  ];
}

/** «چه کاری انجام بدهم؟»: people, decisions, orders and pages, or an order for the Team lead. */
export function Command({ inPage }: { inPage?: boolean }) {
  const shop = useBusiness();
  const toast = useToast();
  const places = findIn(shop, '').slice(-1);
  return (
    <CommandBox
      start={places}
      onSearch={async (words) => findIn(shop, words)}
      onAsk={async () => toast({ text: business.home.asked })}
      labelled={inPage}
      className={inPage ? 'w-full' : 'lg:w-full'}
    />
  );
}
