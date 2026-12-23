'use client';

import { SendHorizontal, Undo2 } from 'lucide-react';
import { useId } from 'react';
import { Button } from '@/components/ui/button';
import { cx } from '@/components/ui/cx';
import { useT } from '@/lib/i18n/client';
import { words } from '@/messages/preview';
import { Seal } from './seal';
import { Rich } from './text';
import type { TalkCard } from './use-talk';
import { waitingEdge, waitingSurface, WaitingText } from './waiting';

const text = words.talks;

/** Always clear: does the agent answer, or a person? With one button to change it. */
export function Answering({ card, className }: { card: TalkCard; className?: string }) {
  const { turn, mine, isDraft } = card;
  if (!mine && turn !== 'agent' && !isDraft) return null;
  const line = mine ? text.mine : turn === 'agent' ? text.answering : text.draftFor;
  return (
    <div className={cx('flex flex-wrap items-center gap-x-3 gap-y-1 text-sm', className)}>
      {!mine && <Seal agent="responder" size="sm" />}
      <p className="min-w-0 flex-1 text-secondary">{line}</p>
      <Button onClick={() => card.answerMyself(!mine)}>
        {mine ? text.giveBack : text.takeOver}
      </Button>
    </div>
  );
}

type ComposerProps = {
  card: TalkCard;
  /** How the box looks: a sheet with space, a tight bar, or a paper of the agent. */
  look: 'sheet' | 'bar' | 'paper';
};

/** The place to write. The draft of the agent is already in it: send, change or put aside. */
export function Composer({ card, look }: ComposerProps) {
  const t = useT();
  const id = useId();
  const { isDraft, why, unsure, problem, discarded } = card;
  if (card.reply || (card.turn === 'agent' && !card.mine)) return null;

  const looks = {
    sheet: cx(
      'gap-3 rounded-md bg-surface-1 p-4',
      isDraft ? cx('rounded-s-none', waitingEdge) : 'border border-border',
    ),
    bar: cx(
      'gap-2 border-t border-border px-3 py-3 @4xl:px-8',
      isDraft ? waitingSurface : 'bg-surface-1',
    ),
    paper: cx(
      'gap-3 rounded-lg border border-border bg-surface-1 p-4 shadow-float',
      isDraft && cx('rounded-s-none', waitingEdge),
    ),
  };
  return (
    <form
      className={cx('grid', looks[look])}
      onSubmit={(event) => {
        event.preventDefault();
        card.send();
      }}
    >
      {unsure && (
        <div className="flex items-start gap-2.5 text-sm">
          <Seal agent="responder" size="sm" />
          <p>
            {text.unsure} <span className="text-secondary">{text.unsureWhy}</span>
          </p>
        </div>
      )}
      {discarded && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <p className="text-secondary">{text.discarded}</p>
          <Button onClick={card.restore}>
            <Undo2 aria-hidden />
            {text.undo}
          </Button>
        </div>
      )}
      <label htmlFor={id} className="flex flex-wrap items-center gap-x-2 text-sm font-medium">
        {isDraft ? (
          <>
            {look === 'paper' && <Seal agent="responder" size="sm" />}
            <WaitingText>{text.draft}</WaitingText>
            {card.edited && <span className="font-normal text-secondary">({text.edited})</span>}
          </>
        ) : (
          text.write
        )}
      </label>
      <textarea
        id={id}
        data-focus={`write ${card.talk.id}`}
        value={card.value}
        onChange={(event) => card.write(event.target.value)}
        placeholder={text.writeHint}
        rows={isDraft ? 3 : 2}
        aria-describedby={problem ? `${id}-problem` : undefined}
        className={cx(
          'field-sizing-content max-h-44 w-full @4xl:max-h-60 resize-none rounded-md bg-surface-1 text-md placeholder:text-muted',
          look === 'sheet' && isDraft ? 'py-1' : 'border border-field-border px-3 py-2',
        )}
      />
      {problem && (
        <p id={`${id}-problem`} role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
      {isDraft && why && (
        <p className="text-sm text-secondary">
          <strong className="font-medium text-primary">{words.slip.why}</strong>{' '}
          <Rich text={why} t={t} />
        </p>
      )}
      <div
        className={cx(
          'flex flex-wrap gap-2',
          look !== 'bar' &&
            'sticky bottom-0 border-t border-border bg-surface-1 py-3 @4xl:static @4xl:border-t-0 @4xl:py-0',
        )}
      >
        <Button type="submit" variant="primary" className="min-w-28">
          <SendHorizontal aria-hidden className="rtl:-scale-x-100" />
          {text.send}
        </Button>
        {isDraft && (
          <Button variant="quiet" onClick={card.discard}>
            {text.discard}
          </Button>
        )}
      </div>
    </form>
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
