'use client';

import { cx } from '@/components/ui/cx';
import type { Slip } from '../data';
import { agentTone } from '@/components/agents/seal';
import {
  SlipActions,
  SlipAsk,
  SlipContent,
  SlipFacts,
  SlipResult,
  SlipWho,
  SlipWhy,
} from '../parts/slip';
import { useSlip } from '../parts/use-slip';
import { waitingEdge } from '@/components/agents/waiting';

/** The slip as a sheet that a colleague hands over: the head has the colour of the agent. */
export function SlipC({ slip }: { slip: Slip }) {
  const card = useSlip(slip);
  if (card.decision) {
    return (
      <SlipResult card={card} className="rounded-lg border border-border bg-surface-1 px-4 py-3" />
    );
  }
  return (
    <article
      className={cx(
        'overflow-clip rounded-e-lg border border-border bg-surface-1 shadow-float',
        waitingEdge,
      )}
    >
      <header className={cx('grid gap-2 px-4 py-3 @4xl:px-6', agentTone[slip.agent])}>
        <SlipWho slip={slip} />
        <SlipAsk card={card} level={2} className="text-lg text-primary @4xl:text-xl" />
      </header>
      <div className="grid gap-4 px-4 py-4 @4xl:px-6">
        <SlipFacts card={card} />
        <SlipContent card={card} paper="rounded-md border border-border px-4 py-3 text-md" />
        <SlipWhy card={card} />
        <SlipActions card={card} docked />
      </div>
    </article>
  );
}

/** The same slip in the lane of its agent on the home page, where the lane already is the frame. */
export function LaneSlipC({ slip }: { slip: Slip }) {
  const card = useSlip(slip);
  if (card.decision) return <SlipResult card={card} className="border-t border-border pt-3" />;
  return (
    <article className={cx('grid gap-3 ps-4', waitingEdge)}>
      <SlipAsk card={card} className="text-md" />
      <SlipFacts card={card} />
      <SlipContent card={card} paper="rounded-md bg-surface-0 px-4 py-3 text-md" />
      <SlipWhy card={card} />
      <SlipActions card={card} />
    </article>
  );
}
