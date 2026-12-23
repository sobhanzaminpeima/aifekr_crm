'use client';

import { ChevronLeft } from 'lucide-react';
import NextLink from 'next/link';
import { cx } from '@/components/ui/cx';
import { shop, words } from '@/messages/preview';
import type { Slip } from '../data';
import { SlipActions, SlipAsk, SlipContent, SlipFacts, SlipResult, SlipWhy } from '../parts/slip';
import { Clock } from '../parts/text';
import { useSlip, type SlipCard } from '../parts/use-slip';
import { WaitingText, waitingEdge } from '@/components/agents/waiting';
import { useView } from '../view-context';
import { Mine, ours, Said, theirs } from './chat';

const Name = ({ slip }: { slip: Slip }) => (
  <>
    <strong className="font-medium text-primary">{shop.agents[slip.agent].name}</strong> ·{' '}
    <Clock time={slip.time} />
  </>
);

/** An agent asks in the conversation; the answer is given with the buttons right below. */
export function SlipB({ slip, docked }: { slip: Slip; docked?: boolean }) {
  const card = useSlip(slip);
  if (card.decision) return <AnswerB card={card} />;
  return (
    <Said from={slip.agent} name={<Name slip={slip} />} wide>
      <article className={cx(theirs, 'grid w-full gap-3 rounded-s-none py-3', waitingEdge)}>
        <SlipAsk card={card} level={2} className="text-lg" />
        <SlipFacts card={card} />
        <SlipContent card={card} paper="rounded-md bg-surface-2 px-3 py-2 leading-body" />
        <SlipWhy card={card} />
        <SlipActions card={card} docked={docked} />
      </article>
    </Said>
  );
}

/** Both sides: what the agent asked, what the owner said, and what came out of it. */
function AnswerB({ card }: { card: SlipCard }) {
  const { slip, decision, text } = card;
  return (
    <>
      <Said from={slip.agent} name={<Name slip={slip} />}>
        <p className={theirs}>{card.ask}</p>
      </Said>
      <Mine>
        <p className={ours}>{decision?.answer === 'yes' ? text.yes : words.slip.reject}</p>
      </Mine>
      <Said from={slip.agent} wide>
        <SlipResult card={card} className={cx(theirs, 'w-full')} />
      </Said>
    </>
  );
}

/** A question that comes after the first one: short, and it opens on its own page. */
export function ShortSlipB({ slip }: { slip: Slip }) {
  const { to } = useView();
  const card = useSlip(slip);
  if (card.decision) return <AnswerB card={card} />;
  return (
    <Said from={slip.agent} name={<Name slip={slip} />} wide>
      <NextLink
        href={to('approval', { slip: slip.id })}
        className={cx(
          theirs,
          'flex w-full items-center gap-3 rounded-s-none hover:bg-surface-2',
          waitingEdge,
        )}
      >
        <span className="grow">
          <span className="block font-medium">{card.ask}</span>
          <WaitingText>{words.team.open}</WaitingText>
        </span>
        <ChevronLeft aria-hidden className="size-4 shrink-0 text-muted ltr:-scale-x-100" />
      </NextLink>
    </Said>
  );
}
