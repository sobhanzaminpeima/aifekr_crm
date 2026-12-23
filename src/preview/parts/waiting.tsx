import type { ReactNode } from 'react';
import { cx } from '@/components/ui/cx';
import { words } from '@/messages/preview';
import { localDigits } from '@/lib/text/digits';

/*
 * Lapis means "waiting for your decision" and nothing else. All classes with this colour in the
 * prototypes are in this file; tests/unit/look.test.ts refuses them anywhere else.
 */

/** The edge at the start side of something that waits. It goes away with the decision. */
export const waitingEdge = 'border-s-4 border-s-waiting';

/** How many things wait. The text for screen readers says for whom. */
export function WaitingCount({ count, className }: { count: number; className?: string }) {
  if (count === 0) return null;
  return (
    <span
      className={cx(
        'inline-grid h-5 min-w-5 place-items-center rounded-lg bg-waiting px-1.5 text-xs leading-none font-medium text-on-waiting',
        className,
      )}
    >
      <span aria-hidden>{localDigits(count, 'fa')}</span>
      <span className="sr-only">
        {words.waitingCount.replace('{count}', localDigits(count, 'fa'))}
      </span>
    </span>
  );
}

export const WaitingText = ({ children }: { children: ReactNode }) => (
  <span className="font-medium text-waiting">{children}</span>
);

/** A small mark at a row of a list. The words beside it say the same. */
export const WaitingDot = () => (
  <span aria-hidden className="size-2.5 shrink-0 rounded-lg bg-waiting" />
);

export const waitingSurface = 'bg-waiting-soft';
