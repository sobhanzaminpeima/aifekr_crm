import type { ReactNode } from 'react';

/** `waiting` (lapis) is only for something the owner has to decide. */
export type BadgeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'waiting';

const tones: Record<BadgeTone, string> = {
  neutral: 'bg-surface-2 text-secondary',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info',
  waiting: 'bg-waiting-soft text-waiting',
};

/** A short state in words. The colour only helps; it never says something alone. */
export function Badge({ tone = 'neutral', children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span className={`inline-flex rounded-sm px-2 text-xs font-medium leading-body ${tones[tone]}`}>
      {children}
    </span>
  );
}
