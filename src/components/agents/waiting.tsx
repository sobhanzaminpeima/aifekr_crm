'use client';

import type { ReactNode } from 'react';
import { cx } from '@/components/ui/cx';
import { useT } from '@/lib/i18n/client';
import { localDigits } from '@/lib/text/digits';

/*
 * Lapis means "waiting for your decision" and nothing else. Parts take the
 * colour from this file (or from Badge); tests/unit/look.test.ts refuses it anywhere else.
 */

/** The edge at the start side of something that waits. It goes away with the decision. */
export const waitingEdge = 'border-s-4 border-s-waiting';

export const waitingSurface = 'bg-waiting-soft';

/** How many things wait. The text for screen readers says for whom. */
export function WaitingCount({ count, className }: { count: number; className?: string }) {
  const t = useT();
  if (count === 0) return null;
  return (
    <span
      className={cx(
        'inline-grid h-5 min-w-5 place-items-center rounded-lg bg-waiting px-1.5 text-xs leading-none font-medium whitespace-nowrap text-on-waiting',
        className,
      )}
    >
      <span aria-hidden>{localDigits(count, t.locale)}</span>
      <span className="sr-only">{t('ui.waitingCount', { count })}</span>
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
