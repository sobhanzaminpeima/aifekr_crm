'use client';

import { LogOut, ShoppingBasket } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { Button, ButtonLink } from '@/components/ui/button';
import { Drawer } from '@/components/ui/overlay';
import { useAct, type Answer } from '@/components/ui/use-act';
import { MoneyText } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';
import type { Money } from '@/lib/money';
import { formatNumber } from '@/lib/text/digits';
import { OfflineLine } from './offline-line';
import { SkipLink } from './skip-link';

type TillFrameProps = {
  /** The shop and the branch. */
  place: { name: string; detail: string };
  cashier: string;
  /** Where the button to leave goes. */
  leave: string;
  /** The products to tap, and the field that a barcode reader writes into. */
  children: ReactNode;
  /** The lines of the basket. */
  basket: ReactNode;
  /** How many pieces are in it. */
  count: number;
  total: Money;
  /** Opens the ways to pay. */
  onPay: () => Answer;
  /** Selling goes on without a connection: how many sales wait in this device. */
  offline?: { waiting: number };
  /** A line above everything. */
  banner?: ReactNode;
};

/** Opens the payment from everywhere. Browsers use this key for nothing. */
const PAY_KEY = 'F9';

/**
 * The point of sale: no menu, very large targets, and the total with the pay button always in sight.
 * On a phone the basket opens as a sheet, and the total stays below the products. F9 pays.
 */
export function TillFrame(props: TillFrameProps) {
  const { place, cashier, leave, children, basket, count, total, onPay } = props;
  const { offline, banner } = props;
  const t = useT();
  const { act, busy, problem } = useAct();
  const payButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== PAY_KEY || event.repeat) return;
      event.preventDefault();
      // Behind an open question the button is not in reach, for the keyboard neither.
      if (!document.querySelector('[role="dialog"], [role="alertdialog"]')) {
        payButton.current?.click();
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  const lines =
    count > 0 ? basket : <p className="py-6 text-secondary">{t('ui.frame.emptyBasket')}</p>;
  const pay = (
    <div className="grid gap-3">
      {/* On a phone the basket stands beside the total, so the products keep the room. */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Drawer
          title={t('ui.frame.basket')}
          trigger={
            <Button className="lg:hidden">
              <ShoppingBasket aria-hidden />
              {t('ui.frame.basket')} ({formatNumber(count, t.locale)})
            </Button>
          }
        >
          {lines}
        </Drawer>
        <p className="flex grow flex-wrap items-baseline justify-end gap-x-3 lg:justify-between">
          <span className="text-sm text-secondary max-sm:sr-only lg:text-md lg:text-primary">
            {t('ui.frame.total')}
          </span>
          <strong className="text-lg leading-title font-bold lg:text-2xl">
            <MoneyText value={total} t={t} />
          </strong>
        </p>
      </div>
      <p role="alert" className="text-sm text-danger empty:hidden">
        {problem}
      </p>
      <Button
        ref={payButton}
        aria-keyshortcuts={PAY_KEY}
        variant="primary"
        large
        busy={busy}
        disabled={count === 0}
        onClick={() => act(onPay)}
        className="w-full"
      >
        {t('ui.frame.pay')}
        <kbd aria-hidden className="hidden font-normal pointer-fine:inline">
          ({PAY_KEY})
        </kbd>
      </Button>
    </div>
  );
  return (
    <div className="flex min-h-dvh flex-col bg-surface-0 tall:h-dvh">
      <SkipLink />
      {banner}
      <OfflineLine
        offline={offline !== undefined}
        text={t('ui.frame.offlineTill', { count: offline?.waiting ?? 0 })}
      />
      <header className="flex min-h-14 shrink-0 items-center gap-4 border-b border-border bg-surface-1 px-4 py-1">
        <h1 className="min-w-0 grow text-md leading-title">
          <span className="block truncate">{place.name}</span>
          <span className="block truncate text-xs font-normal text-secondary">
            {place.detail} · {t('ui.frame.cashier', { name: cashier })}
          </span>
        </h1>
        <ButtonLink variant="quiet" href={leave} className="shrink-0">
          <LogOut aria-hidden className="rtl:-scale-x-100" />
          <span className="max-sm:sr-only">{t('ui.frame.leave')}</span>
        </ButtonLink>
      </header>
      <div className="flex min-h-0 grow flex-col lg:flex-row">
        <main
          id="content"
          tabIndex={-1}
          aria-label={t('ui.frame.products')}
          className="min-h-0 grow overflow-y-auto p-4 -outline-offset-2"
        >
          {children}
        </main>
        <aside
          aria-label={t('ui.frame.basket')}
          className="flex shrink-0 flex-col gap-3 border-t border-border bg-surface-1 px-4 py-3 lg:w-96 lg:py-4 lg:border-s lg:border-t-0"
        >
          <h2 className="text-lg max-lg:sr-only">{t('ui.frame.basket')}</h2>
          <div
            // Reachable by keyboard, because it scrolls.
            tabIndex={0}
            role="group"
            aria-label={t('ui.frame.basket')}
            className="hidden min-h-0 grow overflow-y-auto lg:block"
          >
            {lines}
          </div>
          {pay}
        </aside>
      </div>
    </div>
  );
}
