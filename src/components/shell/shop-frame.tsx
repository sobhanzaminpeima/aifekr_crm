import { ShoppingBag } from 'lucide-react';
import NextLink from 'next/link';
import type { ReactNode } from 'react';
import { ToastProvider } from '@/components/ui/toast';
import type { UiTranslate } from '@/lib/i18n/translate';
import { formatNumber } from '@/lib/text/digits';
import { OfflineLine } from './offline-line';
import { SkipLink } from './skip-link';

type ShopFrameProps = {
  t: UiTranslate;
  shop: { name: string; href: string; logo?: ReactNode };
  /** The groups of products, and pages such as order tracking. */
  links: readonly { href: string; label: string; current?: boolean }[];
  cart: { href: string; count: number };
  /** Address, phone and return rules of the shop. */
  footer: ReactNode;
  /** A line above everything. */
  banner?: ReactNode;
  children: ReactNode;
};

/**
 * The online shop as a buyer sees it. It has the name, logo and colour of the shop (with
 * <BrandStyle>) and nothing of ours, and it asks for no account.
 */
export function ShopFrame({ t, shop, links, cart, footer, banner, children }: ShopFrameProps) {
  return (
    <ToastProvider>
      <div className="flex min-h-dvh flex-col bg-surface-1">
        <SkipLink />
        {banner}
        <OfflineLine />
        <header className="tall:sticky top-0 z-30 border-b border-border bg-surface-1">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 px-4 lg:px-8">
            <NextLink
              href={shop.href}
              className="flex min-h-14 min-w-0 flex-1 items-center gap-3 text-md leading-title font-bold lg:flex-none"
            >
              {shop.logo}
              <span className="line-clamp-2">{shop.name}</span>
            </NextLink>
            <nav
              aria-label={t('ui.frame.shopMenu')}
              className="order-last w-full min-w-0 lg:order-none lg:w-auto lg:grow"
            >
              <ul className="-mx-2 flex flex-wrap">
                {links.map(({ href, label, current }) => (
                  <li key={href}>
                    <NextLink
                      href={href}
                      aria-current={current ? 'page' : undefined}
                      className="flex min-h-control items-center border-b-2 border-transparent px-2 text-sm text-secondary hover:text-primary aria-[current]:border-accent aria-[current]:font-medium aria-[current]:text-primary"
                    >
                      {label}
                    </NextLink>
                  </li>
                ))}
              </ul>
            </nav>
            <NextLink
              href={cart.href}
              className="flex min-h-control shrink-0 items-center gap-4 rounded-md px-3 text-sm font-medium hover:bg-surface-2"
            >
              <span className="relative">
                <ShoppingBag aria-hidden className="size-6" />
                {cart.count > 0 && (
                  <span
                    aria-hidden
                    className="absolute start-4.5 -top-2 grid h-5 min-w-5 place-items-center rounded-lg bg-action px-1 text-xs leading-none text-on-action"
                  >
                    {formatNumber(cart.count, t.locale)}
                  </span>
                )}
              </span>
              <span className="max-sm:sr-only">{t('ui.frame.cart')}</span>
              <span className="sr-only">{t('ui.frame.cartCount', { count: cart.count })}</span>
            </NextLink>
          </div>
        </header>
        <main
          id="content"
          tabIndex={-1}
          className="mx-auto w-full max-w-6xl grow px-4 py-6 outline-none lg:px-8 lg:py-10"
        >
          {children}
        </main>
        <footer className="border-t border-border bg-surface-0">
          <div className="mx-auto max-w-6xl px-4 py-8 text-sm text-secondary lg:px-8">{footer}</div>
        </footer>
      </div>
    </ToastProvider>
  );
}
