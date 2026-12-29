import { CircleStop, Clock, Flag, GitBranch, Play, Zap } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from '@/components/ui/cx';
import type { Step } from '@/lib/automation/schema';

type Kind = 'start' | 'if' | 'wait' | 'action' | 'end';
const ICONS: Record<Kind, ReactNode> = {
  start: <Play />,
  if: <GitBranch />,
  wait: <Clock />,
  action: <Zap />,
  end: <Flag />,
};
export const kindOf = (one: Step['do']): Kind => (one === 'if' || one === 'wait' ? one : 'action');

/**
 * One place on the way. On a wide screen the places hang on a line, and a question shows beside it
 * where a «no» leads. On a phone it is a plain numbered list.
 */
export function Place({
  kind,
  label,
  stops,
  last = false,
  children,
}: {
  kind: Kind;
  label: string;
  stops?: string;
  last?: boolean;
  children?: ReactNode;
}) {
  return (
    <li className="grid gap-x-4 lg:grid-cols-[2.5rem_minmax(0,34rem)_minmax(0,14rem)]">
      <span aria-hidden className="hidden justify-items-center lg:grid lg:grid-rows-[2.5rem_1fr]">
        <span
          className={cx(
            'flex size-10 items-center justify-center border border-field-border bg-surface [&_svg]:size-5',
            kind === 'if' ? 'rotate-45 rounded-sm *:-rotate-45' : 'rounded-full',
          )}
        >
          {ICONS[kind]}
        </span>
        {!last && <span className="w-px bg-field-border" />}
      </span>
      <div className="grid content-start gap-2 pb-5 lg:pt-1.5">
        <p className="text-sm text-secondary">{label}</p>
        {children}
        {stops && <p className="text-sm text-secondary lg:hidden">{stops}</p>}
      </div>
      {stops && (
        <p className="hidden content-start items-center gap-2 pt-2.5 text-sm text-secondary lg:flex lg:h-10">
          <span aria-hidden className="w-6 border-t border-dashed border-field-border" />
          <CircleStop aria-hidden className="size-4 shrink-0" />
          {stops}
        </p>
      )}
    </li>
  );
}
