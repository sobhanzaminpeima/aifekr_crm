'use client';

import { Menu as Base } from '@base-ui/react/menu';
import NextLink from 'next/link';
import type { ReactElement, ReactNode } from 'react';
import { cx } from './cx';
import { itemClass, popupClass } from './popup';

export type MenuItem = {
  label: string;
  icon?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
} & ({ href: string } | { onSelect: () => void });

/** Actions behind a button. `trigger` is a Button or an IconButton. */
export function Menu({ trigger, items }: { trigger: ReactElement; items: readonly MenuItem[] }) {
  return (
    <Base.Root modal={false}>
      <Base.Trigger render={trigger} />
      <Base.Portal>
        <Base.Positioner sideOffset={4} align="end" className="z-50">
          <Base.Popup className={cx(popupClass, 'min-w-48 outline-none')}>
            {items.map((item) => {
              const className = cx(
                itemClass,
                item.danger && 'text-danger',
                '[&_svg]:size-5 [&_svg]:shrink-0',
              );
              const content = (
                <>
                  {item.icon}
                  {item.label}
                </>
              );
              return 'href' in item ? (
                <Base.LinkItem
                  key={item.label}
                  className={className}
                  // The next page comes without a new document, so nothing else would close it.
                  closeOnClick
                  render={<NextLink href={item.href} />}
                >
                  {content}
                </Base.LinkItem>
              ) : (
                <Base.Item
                  key={item.label}
                  className={className}
                  disabled={item.disabled}
                  onClick={item.onSelect}
                >
                  {content}
                </Base.Item>
              );
            })}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}
