'use client';

import type { AgentInfo } from '@/components/agents/seal';
import * as Parts from '@/components/approval/slip-parts';
import { TextArea, TextField } from '@/components/ui/text-field';
import { MoneyText, NumberText } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';
import { shop, words } from '@/messages/preview';
import { amounts, numbers, purchase, type AgentId, type Slip } from '../data';
import { Clock, Rich } from './text';
import type { SlipCard } from './use-slip';

/*
 * The parts of the product's approval slip, filled with the invented shop. Each direction puts them
 * together in its own way.
 */

export const agentInfo = (id: AgentId): AgentInfo => ({ name: shop.agents[id].name, seal: id });

export const SlipWho = ({ slip }: { slip: Slip }) => (
  <Parts.SlipWho agent={agentInfo(slip.agent)} when={<Clock time={slip.time} />} />
);

type AskProps = { card: SlipCard; level?: 2 | 3; className?: string };
export const SlipAsk = ({ card, ...rest }: AskProps) => (
  <Parts.SlipAsk {...rest} data-focus={`ask ${card.slip.id}`}>
    {card.ask}
  </Parts.SlipAsk>
);

export function SlipFacts({ card }: { card: SlipCard }) {
  const t = useT();
  if (!card.slip.risky) return null;
  return (
    <Parts.SlipFacts
      facts={[
        { label: words.slip.people, value: <NumberText value={numbers.people} t={t} /> },
        { label: words.slip.cost, value: <MoneyText value={amounts.cost} t={t} /> },
      ]}
      note={t('ui.slip.noUndo')}
    />
  );
}

function Purchase({ card }: { card: SlipCard }) {
  const t = useT();
  const pieces = (count: number) => <Rich text={words.slip.pieces} values={{ count }} t={t} />;
  return (
    <Parts.BeforeAfter
      before={{ label: words.slip.before, value: pieces(purchase.now) }}
      after={{ label: words.slip.after, value: pieces(purchase.now + card.count) }}
    />
  );
}

/** The exact words that will be sent, or before → after. The same place becomes the field to edit. */
export function SlipContent({ card, paper }: { card: SlipCard; paper: string }) {
  const { slip, text, original, editing, message } = card;
  const isMessage = original !== undefined;
  const to = <p className="text-sm text-secondary">{text.to}</p>;
  if (editing) {
    const field = {
      name: `edit-${slip.id}`,
      required: true,
      value: card.edit ?? original ?? String(purchase.count),
      onChange: (event: { target: { value: string } }) => card.change(event.target.value),
    };
    return (
      <div className="grid gap-2">
        {to}
        {isMessage ? (
          <TextArea
            {...field}
            data-focus={`edit ${slip.id}`}
            label={words.slip.editText}
            rows={5}
            className="text-md"
          />
        ) : (
          <>
            <Purchase card={card} />
            <TextField
              {...field}
              data-focus={`edit ${slip.id}`}
              kind="number"
              label={words.slip.editCount}
              className="text-md"
            />
          </>
        )}
      </div>
    );
  }
  return (
    <div className="grid gap-2">
      {to}
      <div className={paper}>
        {isMessage ? <SlipMessage card={card} message={message!} /> : <Purchase card={card} />}
      </div>
    </div>
  );
}

function SlipMessage({ card, message }: { card: SlipCard; message: string }) {
  const t = useT();
  const { text } = card;
  return (
    <p>
      {/* The owner's own words are shown as written. */}
      {card.changed || !('message' in text) ? message : <Rich text={text.message} t={t} />}
    </p>
  );
}

export function SlipWhy({ card }: { card: SlipCard }) {
  const t = useT();
  return <Parts.SlipWhy why={card.text.why} source={<Rich text={card.text.source} t={t} />} />;
}

export function SlipActions({ card, docked }: { card: SlipCard; docked?: boolean }) {
  const t = useT();
  const { text, editing, confirming, problem } = card;
  if (confirming) {
    const again = shop.slips.coupon;
    return (
      <Parts.SlipAgain
        title={again.confirmTitle}
        text={<Rich text={again.confirmText} t={t} />}
        yes={again.confirmYes}
        onYes={card.approve}
        onNo={card.stopConfirming}
      />
    );
  }
  return (
    <Parts.SlipButtons
      yes={text.yes}
      problem={problem}
      docked={docked}
      onApprove={card.approve}
      onReject={card.reject}
      onEdit={card.startEdit}
      restore={editing ? { label: t('ui.slip.restore'), onSelect: card.restore } : undefined}
    />
  );
}

/** What came out of it, and the way back while there is one. */
export function SlipResult({ card, className }: { card: SlipCard; className?: string }) {
  const t = useT();
  const { decision, text, slip } = card;
  if (!decision) return null;
  const yes = decision.answer === 'yes';
  const soon = yes && !decision.settled && 'message' in text;
  const done = <Rich text={text.done} values={{ count: card.count }} t={t} />;
  return (
    <Parts.SlipResult
      data-focus={`result ${slip.id}`}
      data-result={slip.id}
      yes={yes}
      topic={text.topic}
      changed={card.changed}
      text={!yes ? words.slip.rejected : soon ? words.slip.soon : done}
      onUndo={decision.settled ? undefined : card.undo}
      className={className}
    />
  );
}
