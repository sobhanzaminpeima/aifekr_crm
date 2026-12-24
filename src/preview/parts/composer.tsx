'use client';

import { Undo2 } from 'lucide-react';
import * as Product from '@/components/talk/composer';
import { Button } from '@/components/ui/button';
import { useT } from '@/lib/i18n/client';
import { words } from '@/messages/preview';
import { agentInfo } from './slip';
import { Rich } from './text';
import type { TalkCard } from './use-talk';

const text = words.talks;
const agent = agentInfo('responder');

/** The composer of the product and the line above it, filled with the invented conversations. */
export function Answering({ card, className }: { card: TalkCard; className?: string }) {
  const { turn, mine, isDraft } = card;
  if (!mine && turn !== 'agent' && !isDraft) return null;
  return (
    <Product.Answering
      agent={agent}
      who={mine ? 'you' : turn === 'agent' ? 'agent' : 'draft'}
      onChange={card.answerMyself}
      className={className}
    />
  );
}

type ComposerProps = { card: TalkCard; look: Product.ComposerProps['look'] };

export function Composer({ card, look }: ComposerProps) {
  const t = useT();
  const { isDraft, why, unsure, problem, discarded } = card;
  if (card.reply || (card.turn === 'agent' && !card.mine)) return null;
  return (
    <Product.Composer
      look={look}
      value={card.value}
      onWrite={card.write}
      onSend={card.send}
      problem={problem}
      onRestore={discarded ? card.restore : undefined}
      unsure={unsure ? { agent, why: text.unsureWhy } : undefined}
      draft={
        isDraft
          ? {
              agent,
              edited: card.edited,
              why: why && <Rich text={why} t={t} />,
              onDiscard: card.discard,
            }
          : undefined
      }
      field={{ 'data-focus': `write ${card.talk.id}` } as Product.ComposerProps['field']}
    />
  );
}

/** The state under an answer that was just given, with the way back while it is still here. */
export function ReplyState({ card }: { card: TalkCard }) {
  const settled = card.reply?.settled;
  return (
    <div className="flex flex-wrap items-center gap-x-3 text-sm text-secondary">
      <p role="status">{settled ? text.sent : text.sending}</p>
      {!settled && (
        <Button variant="quiet" className="text-accent" onClick={card.undoSend}>
          <Undo2 aria-hidden />
          {text.undo}
        </Button>
      )}
    </div>
  );
}
