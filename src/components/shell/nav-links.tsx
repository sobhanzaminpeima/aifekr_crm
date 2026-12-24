'use client';

import NextLink from 'next/link';
import { usePathname } from 'next/navigation';
import { WaitingCount } from '@/components/agents/waiting';
import { cx } from '@/components/ui/cx';
import type { NavItem } from './navigation';

/** `words`: the open side menu. `stack`: the icon above its name, collapsed or on a phone. */
export type NavLook = 'words' | 'stack' | 'row';

/** The look of one place in a menu. */
export const placeClass = (look: NavLook, current = false): string =>
  cx(
    'flex min-h-control items-center rounded-md [&_svg]:size-5 [&_svg]:shrink-0',
    look === 'stack'
      ? // With very large text there is no room for five names, so the bar of a phone keeps the icons.
        'min-w-16 flex-col justify-center gap-0.5 px-1.5 py-1 text-center text-xs @max-3xs:min-w-0'
      : 'gap-3 px-3 text-sm',
    current ? 'font-bold text-accent' : 'text-secondary hover:bg-surface-2 hover:text-primary',
    current && look !== 'words' && 'bg-accent-soft',
  );

/** An address may carry a choice, such as a saved view. The place is only its path. */
const pathOf = (href: string): string => href.split('?')[0]!;

type NavLinksProps = {
  items: readonly NavItem[];
  look: NavLook;
  /** The first page of the area, which is the current place only at exactly its own address. */
  home: string;
  onGo?: () => void;
};

export function NavLinks({ items, look, home, onGo }: NavLinksProps) {
  const path = usePathname();
  const first = pathOf(home);
  return items.map(({ href, label, icon, waiting = 0 }) => {
    const place = pathOf(href);
    const current = path === place || (place !== first && path.startsWith(`${place}/`));
    return (
      <li key={href}>
        <NextLink
          href={href}
          onClick={onGo}
          aria-current={current ? 'page' : undefined}
          className={placeClass(look, current)}
        >
          {look !== 'words' && (
            <span className="relative">
              {icon}
              {look === 'stack' && (
                <WaitingCount count={waiting} className="absolute start-3.5 -top-1" />
              )}
            </span>
          )}
          <span className={look === 'stack' ? '@max-3xs:sr-only' : 'grow'}>{label}</span>
          {look !== 'stack' && <WaitingCount count={waiting} />}
        </NextLink>
      </li>
    );
  });
}
