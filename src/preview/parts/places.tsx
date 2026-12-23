'use client';

import { House, MessagesSquare, Stamp, type LucideIcon } from 'lucide-react';
import NextLink from 'next/link';
import { cx } from '@/components/ui/cx';
import { shop, words } from '@/messages/preview';
import { useShop } from '../use-shop';
import { SCREENS, type Screen } from '../view';
import { useView } from '../view-context';
import { WaitingCount } from '@/components/agents/waiting';

const icons: Record<Screen, LucideIcon> = {
  home: House,
  messages: MessagesSquare,
  approval: Stamp,
};

/** The places of the product. `row`: icon beside the name; `text`: only the name. */
export function Places({ look, className }: { look: 'row' | 'stack' | 'text'; className: string }) {
  const { to, screen } = useView();
  const { waitingTalks, waitingSlips } = useShop();
  const counts = { home: 0, messages: waitingTalks.length, approval: waitingSlips.length };
  return (
    <ul className={className}>
      {SCREENS.map((place) => {
        const Icon = icons[place];
        const current = place === screen;
        return (
          <li key={place}>
            <NextLink
              href={to(place)}
              aria-current={current ? 'page' : undefined}
              className={cx(
                'flex min-h-control items-center rounded-md',
                look === 'stack'
                  ? 'min-w-20 flex-col justify-center gap-0.5 px-2 py-1 text-xs'
                  : 'gap-3 px-3 text-sm',
                current ? 'font-medium text-accent' : 'text-secondary hover:text-primary',
                current && look !== 'text' && 'bg-accent-soft',
              )}
            >
              {look !== 'text' && (
                <span className="relative">
                  <Icon aria-hidden className="size-5" />
                  {look === 'stack' && (
                    <WaitingCount count={counts[place]} className="absolute start-4 -top-2" />
                  )}
                </span>
              )}
              <span className={look === 'stack' ? undefined : 'grow'}>{words.screens[place]}</span>
              {look !== 'stack' && <WaitingCount count={counts[place]} />}
            </NextLink>
          </li>
        );
      })}
    </ul>
  );
}

/** The bar of a phone, where the thumb is. */
export const BottomPlaces = () => (
  <nav
    aria-label={words.menu}
    className="shrink-0 border-t border-border bg-surface-1 p-1 @4xl:hidden"
  >
    <Places look="stack" className="flex justify-around" />
  </nav>
);

/** The business and the branch are always visible. */
export const Business = ({ className }: { className?: string }) => (
  <p className={cx('leading-title', className)}>
    <strong className="block font-bold">{shop.name}</strong>
    <span className="text-xs text-secondary">{shop.branch}</span>
  </p>
);

export const BusinessLine = () => (
  <header className="shrink-0 border-b border-border bg-surface-1 px-4 py-1.5 text-xs text-secondary @4xl:hidden">
    <strong className="font-medium text-primary">{shop.name}</strong> · {shop.branch}
  </header>
);
