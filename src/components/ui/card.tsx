import type { ReactNode } from 'react';
import { cx } from './cx';

/** A group that belongs together. Use space and lines first; a card only when that is not enough. */
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cx('min-w-0 rounded-lg border border-border bg-surface-1 p-4 sm:p-5', className)}
    >
      {children}
    </div>
  );
}

type SectionProps = { title: string; text?: ReactNode; actions?: ReactNode; children: ReactNode };

/** A titled part of a page. */
export function Section({ title, text, actions, children }: SectionProps) {
  return (
    <section className="grid min-w-0 gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg">{title}</h2>
          {text && <p className="text-sm text-secondary">{text}</p>}
        </div>
        {actions}
      </header>
      {children}
    </section>
  );
}
