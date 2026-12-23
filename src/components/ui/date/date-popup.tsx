'use client';

import { Popover } from '@base-ui/react/popover';
import { CalendarDays, X } from 'lucide-react';
import { Fragment, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useT } from '@/lib/i18n/client';
import { Button } from '../button';
import { cx } from '../cx';
import { backdropClass } from '../overlay';
import { focusDay } from './month-view';

type DatePopupProps = {
  /** The name of the field. */
  label: string;
  disabled?: boolean;
  anchor: RefObject<HTMLElement | null>;
  className?: string;
  /** Made again each time it opens, so it starts from the typed value. */
  children: (close: () => void) => ReactNode;
};

/** The button of a date field, with its calendar: beside the field, or a bottom sheet on a phone. */
export function DatePopup({ label, disabled, anchor, className, children }: DatePopupProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  // Opened again while it was still closing, the old content would stay without this.
  const [times, setTimes] = useState(0);
  const popup = useRef<HTMLDivElement>(null);
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setTimes(times + 1);
      }}
      modal
    >
      <Popover.Trigger
        disabled={disabled}
        aria-label={t('ui.date.open', { label })}
        title={t('ui.date.open', { label })}
        className={cx(
          'flex w-control shrink-0 items-center justify-center rounded-md text-secondary not-disabled:hover:text-primary disabled:text-muted',
          className,
        )}
      >
        <CalendarDays aria-hidden className="size-5" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Backdrop className={cx(backdropClass, 'sm:hidden')} />
        <Popover.Positioner
          anchor={anchor}
          align="start"
          sideOffset={4}
          collisionPadding={8}
          // On a phone these win over the place that Base UI calculates.
          className="z-50 max-sm:fixed! max-sm:inset-x-0! max-sm:top-auto! max-sm:bottom-0! max-sm:transform-none!"
        >
          <Popover.Popup
            ref={popup}
            initialFocus={() => focusDay(popup.current)}
            className={cx(
              'overflow-y-auto overscroll-contain border-border bg-surface-1 p-4 shadow-float outline-none',
              'transition duration-(--duration-normal) data-starting-style:opacity-0 data-ending-style:opacity-0',
              'max-sm:max-h-[90dvh] max-sm:w-full max-sm:rounded-t-lg max-sm:pt-2 max-sm:pb-[calc(1rem+env(safe-area-inset-bottom))]',
              'max-sm:data-starting-style:translate-y-full max-sm:data-ending-style:translate-y-full',
              'sm:max-h-(--available-height) sm:w-88 sm:max-w-(--available-width) sm:rounded-md sm:border',
            )}
          >
            <header className="flex items-center justify-between gap-2 sm:sr-only">
              <Popover.Title className="text-lg font-bold">{label}</Popover.Title>
              <Popover.Close
                aria-label={t('ui.close')}
                title={t('ui.close')}
                render={<Button variant="quiet" className="size-control shrink-0 px-0" />}
              >
                <X aria-hidden />
              </Popover.Close>
            </header>
            <Fragment key={times}>{children(() => setOpen(false))}</Fragment>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
