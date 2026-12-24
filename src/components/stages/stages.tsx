'use client';

import { MoveHorizontal, Undo2 } from 'lucide-react';
import NextLink from 'next/link';
import {
  useEffect,
  useId,
  useOptimistic,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cx } from '@/components/ui/cx';
import { Menu } from '@/components/ui/menu';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs } from '@/components/ui/tabs';
import { useAct, type Answer } from '@/components/ui/use-act';
import { mixed, MixedText, MoneyText } from '@/components/ui/values';
import { WithState, type LoadState } from '@/components/ui/with-state';
import { useT } from '@/lib/i18n/client';
import { directionOf } from '@/lib/i18n/locale';
import { cardsIn, stageBeside, sumsOf, type Stage, type StageCard } from './cards';

type StagesProps = {
  stages: readonly Stage[];
  cards: readonly StageCard[];
  /** Without it the person may only look. */
  onMove?: (card: string, stage: string) => Answer;
  state?: LoadState;
  /** The first step while there is no card. */
  emptyAction?: ReactNode;
};

type Move = { card: StageCard; to: Stage };
type Part = {
  stages: readonly Stage[];
  cards: readonly StageCard[];
  hintId: string;
  move?: (card: StageCard, to: Stage) => void;
};

/**
 * The pipeline: a board where there is room, and a list with one tab for each stage where there is
 * not. A card moves by dragging, with its menu, or with the arrow keys on the button of the menu. It
 * moves at once, goes back when the server refuses, and can be taken back.
 */
export function Stages({ stages, cards, onMove, state, emptyAction }: StagesProps) {
  const t = useT();
  const hintId = useId();
  const root = useRef<HTMLDivElement>(null);
  const { act, problem } = useAct();
  const [shown, show] = useOptimistic(cards, (now, { card, to }: Move) =>
    now.map((one) => (one.id === card.id ? { ...one, stage: to.id } : one)),
  );
  const [last, setLast] = useState<{ card: StageCard; from?: Stage; to: Stage }>();
  /** The button of a card is made anew in its new column, so the focus has to follow it. */
  const [follow, setFollow] = useState<{ card: string }>();
  useEffect(() => {
    if (!follow) return;
    // One frame later, because the closing menu first gives the focus to the button that is gone.
    const frame = requestAnimationFrame(() => {
      const all = root.current?.querySelectorAll<HTMLElement>('[data-move]') ?? [];
      const button = [...all].find(
        (one) => one.dataset.move === follow.card && one.checkVisibility(),
      );
      // In the list of a phone the card is now behind another tab.
      (button ?? root.current?.querySelector<HTMLElement>('[data-part="moved"]'))?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [follow]);

  function move(card: StageCard, to: Stage, back = false) {
    if (card.stage === to.id) return;
    act(
      () => {
        show({ card, to });
        setFollow({ card: card.id });
        return onMove!(card.id, to.id);
      },
      () =>
        setLast({
          card: { ...card, stage: to.id },
          from: back ? undefined : stages.find(({ id }) => id === card.stage),
          to,
        }),
    );
  }
  const part: Part = { stages, cards: shown, hintId, move: onMove && move };
  const from = last?.from;
  return (
    <WithState
      t={t}
      state={state}
      loading={
        <div aria-hidden className="flex gap-3 overflow-hidden">
          {[1, 2, 3].map((column) => (
            <div key={column} className="grid w-64 shrink-0 gap-3">
              <Skeleton className="h-6 w-24" />
              <Skeleton className="h-28" />
              <Skeleton className="h-28" />
            </div>
          ))}
        </div>
      }
      empty={
        cards.length === 0 && {
          title: t('ui.stages.noneTitle'),
          text: t('ui.stages.noneText'),
          action: emptyAction,
        }
      }
    >
      <div ref={root} className="@container grid min-w-0 gap-3">
        <p id={hintId} hidden>
          {t('ui.stages.moveHint')}
        </p>
        <div className="flex flex-wrap items-center gap-x-3 text-sm @3xl:min-h-control">
          <p role="alert" className="text-danger empty:hidden">
            {problem}
          </p>
          <p role="status" data-part="moved" tabIndex={-1} className="outline-none empty:hidden">
            {last &&
              !problem &&
              t('ui.stages.moved', { name: last.card.title, stage: last.to.name })}
          </p>
          {from && !problem && (
            <Button variant="quiet" onClick={() => move(last.card, from, true)}>
              <Undo2 aria-hidden />
              {t('ui.undo')}
            </Button>
          )}
        </div>
        <div className="hidden min-w-0 @3xl:block">
          <StageBoard {...part} />
        </div>
        <div className="min-w-0 @3xl:hidden">
          <StageList {...part} />
        </div>
      </div>
    </WithState>
  );
}

function StageBoard({ stages, cards, hintId, move }: Part) {
  const t = useT();
  const [dragged, setDragged] = useState<StageCard>();
  const [over, setOver] = useState<string>();
  return (
    <div
      role="group"
      aria-label={t('ui.stages.label')}
      // Reachable by keyboard, because many stages scroll in their own place.
      tabIndex={0}
      className="flex items-stretch gap-2 overflow-x-auto pb-3"
    >
      {stages.map((stage) => {
        const inside = cardsIn(cards, stage.id);
        return (
          <section
            key={stage.id}
            aria-label={stage.name}
            data-stage={stage.id}
            onDragOver={(event) => {
              if (!dragged) return;
              event.preventDefault();
              if (over !== stage.id) setOver(stage.id);
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setOver(undefined);
              }
            }}
            onDrop={(event) => {
              event.preventDefault();
              if (dragged) move?.(dragged, stage);
              setDragged(undefined);
              setOver(undefined);
            }}
            className={cx(
              'flex min-w-52 flex-1 flex-col gap-3 rounded-lg border bg-surface-0 p-2',
              over === stage.id ? 'border-accent bg-accent-soft' : 'border-transparent',
            )}
          >
            <header className="px-1 pt-1">
              <h2 className="text-md">{stage.name}</h2>
              <Sums cards={inside} />
            </header>
            {inside.length === 0 && (
              <p className="py-6 text-center text-sm text-secondary">{t('ui.stages.empty')}</p>
            )}
            <ul className="grid grid-cols-1 gap-2 empty:hidden">
              {inside.map((card) => (
                <li
                  key={card.id}
                  draggable={move !== undefined}
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = 'move';
                    // Firefox starts no drag without data.
                    event.dataTransfer.setData('text/plain', card.title);
                    setDragged(card);
                  }}
                  onDragEnd={() => {
                    setDragged(undefined);
                    setOver(undefined);
                  }}
                  className={cx(move && 'cursor-grab', dragged?.id === card.id && 'opacity-50')}
                >
                  <Card {...{ card, stages, hintId, move }} compact />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function StageList({ stages, cards, hintId, move }: Part) {
  const t = useT();
  return (
    <Tabs
      label={t('ui.stages.label')}
      tabs={stages.map((stage) => {
        const inside = cardsIn(cards, stage.id);
        return {
          value: stage.id,
          label: stage.name,
          count: inside.length,
          content: (
            <div className="grid gap-3">
              <Sums cards={inside} />
              {inside.length === 0 && (
                <p className="py-8 text-center text-secondary">{t('ui.stages.empty')}</p>
              )}
              <ul className="grid grid-cols-1 gap-2 empty:hidden">
                {inside.map((card) => (
                  <li key={card.id}>
                    <Card {...{ card, stages, hintId, move }} />
                  </li>
                ))}
              </ul>
            </div>
          ),
        };
      })}
    />
  );
}

function Sums({ cards }: { cards: readonly StageCard[] }) {
  const t = useT();
  return (
    <p className="text-sm text-secondary">
      {t('ui.stages.count', { count: cards.length })}
      {sumsOf(cards).map((sum) => (
        <span key={sum.currency}>
          {' · '}
          <MoneyText value={sum} t={t} />
        </span>
      ))}
    </p>
  );
}

type CardProps = Omit<Part, 'cards'> & { card: StageCard; compact?: boolean };

function Card({ card, stages, hintId, move, compact }: CardProps) {
  const t = useT();
  const { title, customer, amount, next, late, owner, href } = card;
  // On the board each stage has a title, in the list its tab is the name.
  const Title = compact ? 'h3' : 'h2';

  function withArrows(event: KeyboardEvent) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const forward = (event.key === 'ArrowLeft') === (directionOf(t.locale) === 'rtl');
    const to = stageBeside(stages, card.stage, forward ? 1 : -1);
    event.preventDefault();
    if (to) move!(card, to);
  }
  const badge = (
    <span className="shrink-0">
      <Badge tone="warning">{t('ui.stages.late')}</Badge>
    </span>
  );
  return (
    <article className="grid grid-cols-1 gap-2 rounded-md border border-border bg-surface-1 p-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 grow">
          <Title className="font-medium">
            {href ? (
              <NextLink href={href} draggable={false} className="hover:text-accent hover:underline">
                <MixedText>{title}</MixedText>
              </NextLink>
            ) : (
              <MixedText>{title}</MixedText>
            )}
          </Title>
          {customer && <p className="text-sm text-secondary">{customer}</p>}
        </div>
        {/* In the narrow column of the board the name needs the whole line. */}
        {late && !compact && badge}
      </div>
      {next && <p className="text-sm">{mixed(next)}</p>}
      {late && compact && badge}
      <div className="flex flex-wrap items-end gap-x-1">
        <p className="grid min-w-0 text-sm text-secondary">
          {amount && (
            <strong className="font-medium text-primary">
              <MoneyText value={amount} t={t} />
            </strong>
          )}
          {owner && <span>{owner}</span>}
        </p>
        {move && (
          <Menu
            trigger={
              <Button
                variant={compact ? 'quiet' : 'secondary'}
                data-move={card.id}
                aria-label={t('ui.stages.move', { name: title })}
                aria-describedby={hintId}
                onKeyDown={withArrows}
                className={cx('ms-auto shrink-0', compact && '-me-2 -mb-2 w-control px-0')}
              >
                <MoveHorizontal aria-hidden />
                {!compact && t('ui.stages.moveShort')}
              </Button>
            }
            items={stages
              .filter(({ id }) => id !== card.stage)
              .map((to) => ({
                label: t('ui.stages.moveTo', { stage: to.name }),
                onSelect: () => move(card, to),
              }))}
          />
        )}
      </div>
    </article>
  );
}
