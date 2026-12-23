'use client';

import type { ReactNode } from 'react';
import { cx } from '@/components/ui/cx';
import { Seal, type SealId } from '../parts/seal';

const bubble = 'w-fit max-w-full min-w-0 rounded-lg px-3.5 py-2 text-md @4xl:text-sm';
export const theirs = cx(bubble, 'rounded-ss-sm border border-border bg-surface-1');
export const ours = cx(bubble, 'rounded-es-sm bg-surface-3');

type SaidProps = { from: SealId; name?: ReactNode; children: ReactNode; wide?: boolean };

/** Something a colleague says: the seal at the side, one or more bubbles beside it. */
export const Said = ({ from, name, children, wide }: SaidProps) => (
  <div className="flex max-w-2xl items-start gap-2">
    <Seal agent={from} size="sm" />
    <div className={cx('grid min-w-0 justify-items-start gap-1.5', wide && 'grow')}>
      {name && <p className="pt-0.5 text-xs text-secondary">{name}</p>}
      {children}
    </div>
  </div>
);

/** The owner's side of the conversation. */
export const Mine = ({ children }: { children: ReactNode }) => (
  <div className="ms-auto grid max-w-[85%] justify-items-end gap-1 @4xl:max-w-xl">{children}</div>
);

/** The scrolling part of a conversation. */
export const Chat = ({ children, label }: { children: ReactNode; label: string }) => (
  <section
    aria-label={label}
    // Reachable by keyboard, because it scrolls.
    tabIndex={0}
    className="grid min-h-0 grow content-start gap-4 overflow-y-auto bg-surface-0 px-3 pt-4 -outline-offset-2 @4xl:px-8 @4xl:pt-6"
  >
    {children}
    {/* Space at the end. As padding it would lift the buttons that stick to the bottom. */}
    <div className="h-1" />
  </section>
);
