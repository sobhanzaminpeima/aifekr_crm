'use client';

import { Dialog as Base } from '@base-ui/react/dialog';
import { X } from 'lucide-react';
import type { ReactElement, ReactNode, RefObject } from 'react';
import { useT } from '@/lib/i18n/client';
import { cx } from './cx';
import { Button } from './button';

export const backdropClass =
  'fixed inset-0 z-40 bg-overlay transition-opacity data-starting-style:opacity-0 data-ending-style:opacity-0';

/** In the middle of the window. */
export const dialogClass =
  'fixed inset-0 z-40 m-auto flex h-fit max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md flex-col rounded-lg bg-surface-1 shadow-float transition-opacity data-starting-style:opacity-0 data-ending-style:opacity-0';

/** From the bottom on a phone, at the end side on a wider window. */
const drawerClass = cx(
  'fixed inset-x-0 bottom-0 z-40 flex max-h-[85dvh] flex-col rounded-t-lg bg-surface-1 shadow-float transition-transform duration-(--duration-normal)',
  'data-starting-style:translate-y-full data-ending-style:translate-y-full',
  'sm:inset-y-0 sm:start-auto sm:end-0 sm:max-h-none sm:w-md sm:rounded-none',
  'sm:data-starting-style:translate-y-0 sm:data-ending-style:translate-y-0',
  'sm:ltr:data-starting-style:translate-x-full sm:ltr:data-ending-style:translate-x-full',
  'sm:rtl:data-starting-style:-translate-x-full sm:rtl:data-ending-style:-translate-x-full',
);

type OverlayProps = {
  title: string;
  description?: string;
  children?: ReactNode;
  /** The buttons at the bottom. They stay visible when the content scrolls. */
  footer?: ReactNode;
  /** The button that opens it; it gets the focus back. */
  trigger?: ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Gets the focus first, when Enter should go on. Without it, the first control: the close button. */
  initialFocus?: RefObject<HTMLElement | null>;
};

function Overlay({ className, ...props }: OverlayProps & { className: string }) {
  const { title, description, children, footer, trigger, open, onOpenChange, initialFocus } = props;
  const t = useT();
  return (
    <Base.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <Base.Trigger render={trigger} />}
      <Base.Portal>
        <Base.Backdrop className={backdropClass} />
        <Base.Popup className={className} initialFocus={initialFocus}>
          <header className="flex items-start gap-2 ps-5 pe-2 pt-2">
            <Base.Title className="grow py-2 text-lg">{title}</Base.Title>
            {/* No Tooltip here: it opens with the focus, and would take the first Escape for itself. */}
            <Base.Close
              title={t('ui.close')}
              aria-label={t('ui.close')}
              render={<Button variant="quiet" className="size-control shrink-0 px-0" />}
            >
              <X aria-hidden />
            </Base.Close>
          </header>
          <div className="grid gap-4 overflow-y-auto overscroll-contain px-5 pt-1 pb-5">
            {description && (
              <Base.Description className="text-sm text-secondary">{description}</Base.Description>
            )}
            {children}
          </div>
          {footer && (
            <footer className="flex flex-wrap gap-3 border-t border-border px-5 py-4">
              {footer}
            </footer>
          )}
        </Base.Popup>
      </Base.Portal>
    </Base.Root>
  );
}

/** A short question or a small form. The page behind waits. */
export const Dialog = (props: OverlayProps) => <Overlay {...props} className={dialogClass} />;

/** Details or a longer form beside the page; a sheet from the bottom on a phone. */
export const Drawer = (props: OverlayProps) => <Overlay {...props} className={drawerClass} />;
