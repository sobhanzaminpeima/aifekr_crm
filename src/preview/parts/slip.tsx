'use client';

import { ArrowLeft, Check, Undo2, X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { cx } from '@/components/ui/cx';
import { TextArea, TextField } from '@/components/ui/text-field';
import { MoneyText, NumberText } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';
import { shop, words } from '@/messages/preview';
import { amounts, numbers, purchase, type Slip } from '../data';
import { Seal } from './seal';
import { Clock, Rich } from './text';
import type { SlipCard } from './use-slip';

/*
 * The parts of an approval slip in the order of DESIGN section 5: who and when, the question, the
 * exact result, why, and the buttons. Each direction puts them together in its own way.
 */

export function SlipWho({ slip, size }: { slip: Slip; size?: 'sm' | 'md' | 'lg' }) {
  const [before, after] = words.slip.from.split('{agent}');
  return (
    <p className="flex items-center gap-2.5 text-sm text-secondary">
      <Seal agent={slip.agent} size={size} />
      <span>
        {before}
        <strong className="font-medium text-primary">{shop.agents[slip.agent].name}</strong>
        {after} · <Clock time={slip.time} />
      </span>
    </p>
  );
}

type AskProps = { card: SlipCard; level?: 2 | 3; className?: string };
export function SlipAsk({ card, level = 3, className }: AskProps) {
  const Title = level === 2 ? 'h2' : 'h3';
  return (
    <Title
      data-focus={`ask ${card.slip.id}`}
      tabIndex={-1}
      className={cx('outline-none', className)}
    >
      {card.ask}
    </Title>
  );
}

/** Large numbers for work that cannot be taken back: how many people, how much money. */
export function SlipFacts({ card, className }: { card: SlipCard; className?: string }) {
  const t = useT();
  if (!card.slip.risky) return null;
  return (
    <div className={cx('grid gap-1', className)}>
      <dl className="flex flex-wrap gap-x-5 gap-y-2 @4xl:gap-x-12">
        <div className="flex flex-col-reverse">
          <dt className="text-sm text-secondary">{words.slip.people}</dt>
          <dd className="text-xl leading-title font-bold @4xl:text-2xl">
            <NumberText value={numbers.people} t={t} />
          </dd>
        </div>
        <div className="flex flex-col-reverse">
          <dt className="text-sm text-secondary">{words.slip.cost}</dt>
          <dd className="text-xl leading-title font-bold @4xl:text-2xl">
            <MoneyText value={amounts.cost} t={t} />
          </dd>
        </div>
      </dl>
      <p className="text-sm font-medium">{words.slip.risky}</p>
    </div>
  );
}

function Purchase({ card }: { card: SlipCard }) {
  const t = useT();
  const cell = (label: string, count: number, strong: boolean) => (
    <div>
      <dt className="text-sm text-secondary">{label}</dt>
      <dd className={strong ? 'text-xl font-bold' : 'text-xl text-secondary'}>
        <Rich text={words.slip.pieces} values={{ count }} t={t} />
      </dd>
    </div>
  );
  return (
    <dl className="flex flex-wrap items-center gap-x-6 gap-y-2">
      {cell(words.slip.before, purchase.now, false)}
      <ArrowLeft aria-hidden className="size-5 text-muted ltr:-scale-x-100" />
      {cell(words.slip.after, purchase.now + card.count, true)}
    </dl>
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

/** One line with the reason, and the source one step behind it. */
export function SlipWhy({ card, className }: { card: SlipCard; className?: string }) {
  const t = useT();
  return (
    <div className={cx('text-sm text-secondary', className)}>
      <p>
        <strong className="font-medium text-primary">{words.slip.why}</strong> {card.text.why}
      </p>
      <details>
        <summary className="flex min-h-control w-fit items-center underline underline-offset-4">
          {words.slip.source}
        </summary>
        <p>
          <Rich text={card.text.source} t={t} />
        </p>
      </details>
    </div>
  );
}

type ActionsProps = {
  card: SlipCard;
  /**
   * On a phone the buttons stay above the menu while a long slip scrolls behind them. Only where the
   * slip starts at the top of the page: nobody may approve a text before seeing it.
   */
  docked?: boolean;
};
export function SlipActions({ card, docked }: ActionsProps) {
  const { text, editing, confirming, problem } = card;
  if (confirming) return <SlipAgain card={card} />;
  return (
    <div
      className={cx(
        'grid gap-2',
        docked &&
          'sticky bottom-0 -mb-px border-t border-border bg-surface-1 py-3 @4xl:static @4xl:border-t-0 @4xl:py-0',
      )}
    >
      <p role="alert" className="text-sm text-danger empty:hidden">
        {problem}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" className="min-w-24 @4xl:min-w-28" onClick={card.approve}>
          {text.yes}
        </Button>
        {editing ? (
          <Button onClick={card.restore}>
            {'message' in text ? words.slip.restore : words.slip.restoreCount}
          </Button>
        ) : (
          <Button onClick={card.startEdit}>{words.slip.edit}</Button>
        )}
        <Button className="min-w-16" onClick={card.reject}>
          {words.slip.reject}
        </Button>
      </div>
    </div>
  );
}

/** The second question of risky work. It is in the same place, so nothing covers the slip. */
function SlipAgain({ card }: { card: SlipCard }) {
  const t = useT();
  const no = useRef<HTMLButtonElement>(null);
  useEffect(() => no.current?.focus(), []);
  const text = shop.slips.coupon;
  return (
    <div
      role="group"
      aria-label={text.confirmTitle}
      className="proto-arrive grid gap-3 rounded-md border border-field-border bg-surface-1 p-4"
    >
      <p className="text-lg leading-title font-bold">{text.confirmTitle}</p>
      <p className="text-sm">
        <Rich text={text.confirmText} t={t} />
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={card.approve}>
          {text.confirmYes}
        </Button>
        <Button ref={no} onClick={card.stopConfirming}>
          {words.slip.notYet}
        </Button>
      </div>
    </div>
  );
}

/** What came out of it, and the way back while there is one. */
export function SlipResult({ card, className }: { card: SlipCard; className?: string }) {
  const t = useT();
  const { decision, text, slip } = card;
  if (!decision) return null;
  const yes = decision.answer === 'yes';
  const soon = yes && !decision.settled && 'message' in text;
  let shown: ReactNode = words.slip.rejected;
  if (yes) shown = <Rich text={text.done} values={{ count: card.count }} t={t} />;
  if (soon) shown = words.slip.soon;
  const Icon = yes ? Check : X;
  return (
    <div
      data-focus={`result ${slip.id}`}
      tabIndex={-1}
      data-result={slip.id}
      className={cx('proto-arrive flex items-center gap-3 outline-none', className)}
    >
      <Icon aria-hidden className={cx('size-5 shrink-0', yes ? 'text-success' : 'text-muted')} />
      <div className="min-w-0 grow">
        <p className="font-medium">
          {text.topic}
          {yes && card.changed && (
            <span className="font-normal text-secondary"> ({words.slip.changed})</span>
          )}
        </p>
        <p className="text-sm text-secondary">{shown}</p>
      </div>
      {!decision.settled && (
        <Button className="shrink-0" onClick={card.undo}>
          <Undo2 aria-hidden />
          {words.slip.undo}
        </Button>
      )}
    </div>
  );
}
