import type { ReactNode } from 'react';
import { cx } from '@/components/ui/cx';

/** The eleven agents of SPEC section 3. */
export type SealId =
  | 'lead'
  | 'setup'
  | 'responder'
  | 'recorder'
  | 'sales'
  | 'followup'
  | 'retention'
  | 'finance'
  | 'content'
  | 'stock'
  | 'adviser';

/** An agent as people see it: its name in the words of the business, and its seal. */
export type AgentInfo = { name: string; seal: SealId };

/**
 * One quiet colour and one simple shape for each agent, the same everywhere, beside the name. There
 * are six colour families, so some agents share one; shape and name are always different.
 */
export const agentTone: Record<SealId, string> = {
  lead: 'bg-surface-3 text-primary',
  responder: 'bg-agent-teal-soft text-agent-teal',
  followup: 'bg-agent-ochre-soft text-agent-ochre',
  finance: 'bg-agent-olive-soft text-agent-olive',
  stock: 'bg-agent-plum-soft text-agent-plum',
  retention: 'bg-agent-rose-soft text-agent-rose',
  recorder: 'bg-agent-stone-soft text-agent-stone',
  setup: 'bg-agent-stone-soft text-agent-stone',
  sales: 'bg-agent-ochre-soft text-agent-ochre',
  content: 'bg-agent-rose-soft text-agent-rose',
  adviser: 'bg-agent-teal-soft text-agent-teal',
};

const marks: Record<SealId, ReactNode> = {
  // One in the middle, the others around it.
  lead: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2l2.5 4h-5zM12 22l-2.5-4h5zM2 12l4-2.5v5zM22 12l-4 2.5v-5z" fillOpacity="0.55" />
    </>
  ),
  // A question and its answer.
  responder: (
    <>
      <circle cx="8.5" cy="9" r="5" />
      <circle cx="17" cy="16.5" r="3.5" fillOpacity="0.55" />
    </>
  ),
  // Somebody who has gone, and a line that follows.
  followup: (
    <>
      <path d="M4 5h5l6 7-6 7H4l6-7z" />
      <path d="M13 5h3l5 7-5 7h-3l5-7z" fillOpacity="0.55" />
    </>
  ),
  // Two halves that fit.
  finance: (
    <>
      <path d="M12 3v18L3 12z" />
      <path d="M12 3v18l9-9z" fillOpacity="0.55" />
    </>
  ),
  // Boxes on boxes.
  stock: (
    <>
      <path d="M3 13h8v8H3zM13 13h8v8h-8z" />
      <path d="M8 3h8v8H8z" fillOpacity="0.55" />
    </>
  ),
  // Two circles that meet again.
  retention: (
    <>
      <circle cx="8.5" cy="12" r="5.5" />
      <circle cx="15.5" cy="12" r="5.5" fillOpacity="0.55" />
    </>
  ),
  // Lines on a page.
  recorder: (
    <>
      <path d="M4 4h16v4H4zM4 16h7v4H4z" />
      <path d="M4 10h12v4H4z" fillOpacity="0.55" />
    </>
  ),
  // The first piece in an empty frame.
  setup: (
    <>
      <path d="M3 3h10v10H3z" />
      <path d="M15 3h6v18H3v-6h12z" fillOpacity="0.55" />
    </>
  ),
  // Steps that go up.
  sales: (
    <>
      <path d="M15 4h6v17h-6z" />
      <path d="M9 10h6v11H9zM3 15h6v6H3z" fillOpacity="0.55" />
    </>
  ),
  // A picture above its words.
  content: (
    <>
      <path d="M4 3h16v10H4z" />
      <path d="M4 15h16v2H4zM4 19h10v2H4z" fillOpacity="0.55" />
    </>
  ),
  // A point that everything looks at.
  adviser: (
    <>
      <circle cx="12" cy="12" r="3.5" />
      <path
        d="M12 4c5 0 8 4 10 8-2 4-5 8-10 8S4 16 2 12c2-4 5-8 10-8zm0 3a5 5 0 100 10 5 5 0 000-10z"
        fillOpacity="0.55"
      />
    </>
  ),
};

const sizes = {
  xs: 'size-5 rounded-sm [&_svg]:size-3',
  sm: 'size-7 rounded-sm [&_svg]:size-4',
  md: 'size-10 rounded-md [&_svg]:size-6',
  lg: 'size-14 rounded-lg [&_svg]:size-8',
};

export function Seal({ agent, size = 'md' }: { agent: SealId; size?: keyof typeof sizes }) {
  return (
    <span
      aria-hidden
      className={cx('grid shrink-0 place-items-center', agentTone[agent], sizes[size])}
    >
      <svg viewBox="0 0 24 24" fill="currentColor">
        {marks[agent]}
      </svg>
    </span>
  );
}
