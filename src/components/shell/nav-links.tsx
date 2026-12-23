'use client';

import NextLink from 'next/link';
import { usePathname } from 'next/navigation';
import { cx } from '@/components/ui/cx';
import { useT } from '@/lib/i18n/client';
import { navigation } from './navigation';

/** The look of one place in a menu: icon above the name, or beside it in the open side menu. */
export const placeClass = (row: boolean, current = false): string =>
  cx(
    'flex min-h-control min-w-16 items-center rounded-md px-3 [&_svg]:size-5 [&_svg]:shrink-0',
    row ? 'gap-3 text-sm' : 'flex-col justify-center gap-0.5 py-1 text-xs',
    current
      ? 'bg-accent-soft font-medium text-accent'
      : 'text-secondary hover:bg-surface-2 hover:text-primary',
  );

export function NavLinks({ row }: { row: boolean }) {
  const t = useT();
  const path = usePathname();
  return navigation.map(({ href, label, icon: Icon }) => {
    const current = href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`);
    return (
      <li key={href}>
        <NextLink
          href={href}
          aria-current={current ? 'page' : undefined}
          className={placeClass(row, current)}
        >
          <Icon aria-hidden />
          {t(label)}
        </NextLink>
      </li>
    );
  });
}
