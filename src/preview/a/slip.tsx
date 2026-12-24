'use client';

import { cx } from '@/components/ui/cx';
import type { Slip } from '../data';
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

/** The slip as a letter: no box, one lapis line, the question as the title. */
export function SlipA({ slip, large }: { slip: Slip; large?: boolean }) {
  const card = useSlip(slip);
  if (card.decision) return <ResultA slip={slip} />;
  return (
    <article className={cx('grid gap-5 ps-5 @4xl:ps-8', waitingEdge)}>
      <div className="grid gap-3">
        <SlipWho slip={slip} />
        <SlipAsk
          card={card}
          level={large ? 2 : 3}
          className={large ? 'text-xl @4xl:text-2xl' : 'text-lg @4xl:text-xl'}
        />
      </div>
      <SlipFacts card={card} />
      <SlipContent card={card} paper="text-md leading-body" />
      <SlipWhy card={card} />
      <SlipActions card={card} docked={large} />
    </article>
  );
}

export function ResultA({ slip }: { slip: Slip }) {
  return <SlipResult card={useSlip(slip)} className="border-y border-border py-4" />;
}
