'use client';

import { CircleAlert, Undo2 } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { Seal, type AgentInfo } from '@/components/agents/seal';
import { Button } from '@/components/ui/button';
import { cx } from '@/components/ui/cx';
import { Skeleton } from '@/components/ui/skeleton';
import { useAct, type Answer } from '@/components/ui/use-act';
import { mixed } from '@/components/ui/values';
import { WithState, type LoadState } from '@/components/ui/with-state';
import { useT } from '@/lib/i18n/client';
import { directionOfText } from '@/lib/text/direction';
import { dayIn, formatTime } from '@/lib/time';
import { DayName } from '../customer/day-name';
import { ourBubble, theirBubble } from './bubble';

export type Message = {
  id: string;
  /** `you` is the person who looks at it; a colleague is named. */
  from: 'customer' | 'you' | { agent: AgentInfo } | { person: string };
  text: string;
  /** The same text with codes and amounts in the right direction, when the page knows them. */
  shown?: ReactNode;
  at: Date;
  /** Only for our own messages. `failed` says why and what to do. */
  state?: 'sending' | 'sent' | 'seen' | { failed: string };
};

type ConversationProps = {
  messages: readonly Message[];
  /** The zone of the business. */
  zone: string;
  now: Date;
  state?: LoadState;
  /** Takes back a message that is still `sending`. */
  onUndo?: (id: string) => Answer;
  onRetry?: (id: string) => Answer;
  /** Set when there are older messages. */
  onOlder?: () => Answer;
  className?: string;
};

/**
 * The messages with one customer, the newest at the bottom. It scrolls in its own place: give it a
 * height, or put it in a column that has one. It goes to the end when it opens and with a new
 * message, but not while somebody reads further up.
 */
export function Conversation(props: ConversationProps) {
  const { messages, zone, now, state, onOlder, className } = props;
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  const older = useAct();
  const last = messages.at(-1);
  const mine = last?.from === 'you';

  useEffect(() => {
    const element = box.current;
    if (element && (atEnd.current || mine)) element.scrollTop = element.scrollHeight;
  }, [last?.id, mine, state]);

  const loading = (
    <>
      <Skeleton className="h-14 w-3/5 rounded-lg" />
      <Skeleton className="ms-auto h-20 w-3/5 rounded-lg" />
      <Skeleton className="h-10 w-2/5 rounded-lg" />
    </>
  );
  return (
    <div
      ref={box}
      role="log"
      aria-label={t('ui.talk.list')}
      // Reachable by keyboard, because it scrolls. `relative` keeps hidden texts inside of it.
      tabIndex={0}
      onScroll={({ currentTarget: { scrollTop, scrollHeight, clientHeight } }) => {
        atEnd.current = scrollHeight - scrollTop - clientHeight < 48;
      }}
      className={cx(
        '@container relative min-h-0 grow overflow-y-auto bg-surface-0 px-3 py-4 -outline-offset-2',
        className,
      )}
    >
      <WithState
        t={t}
        state={state}
        loading={loading}
        empty={
          messages.length === 0 && { title: t('ui.talk.noneTitle'), text: t('ui.talk.noneText') }
        }
      >
        {onOlder && (
          <div className="mb-4 grid justify-items-center gap-1">
            <Button variant="quiet" busy={older.busy} onClick={() => older.act(onOlder)}>
              {t('ui.talk.older')}
            </Button>
            <p role="alert" className="text-sm text-danger empty:hidden">
              {older.problem}
            </p>
          </div>
        )}
        <ol className="mx-auto grid max-w-3xl gap-4">
          {messages.map((message, index) => {
            const day = dayIn(message.at, zone);
            const before = messages[index - 1];
            const newDay = !before || dayIn(before.at, zone) !== day;
            return (
              <li key={message.id} className="grid gap-4">
                {newDay && (
                  <p className="text-center text-xs text-secondary">
                    <DayName day={day} today={dayIn(now, zone)} />
                  </p>
                )}
                <Said message={message} {...props} />
              </li>
            );
          })}
        </ol>
      </WithState>
    </div>
  );
}

function Said({ message, zone, onUndo, onRetry }: ConversationProps & { message: Message }) {
  const t = useT();
  const { id, from, text, shown, at, state } = message;
  const { act, busy, problem } = useAct();
  const theirs = from === 'customer';
  const agent = typeof from === 'object' && 'agent' in from ? from.agent : null;
  const person = typeof from === 'object' && 'person' in from ? from.person : null;
  const failed = typeof state === 'object' ? state.failed : null;
  return (
    <div
      className={cx(
        'flex max-w-[88%] items-start gap-2 @xl:max-w-[75%]',
        !theirs && 'justify-self-end',
      )}
    >
      {agent && <Seal agent={agent.seal} size="sm" />}
      <div className={cx('grid min-w-0 gap-1', !theirs && !agent && 'justify-items-end')}>
        <p
          dir={directionOfText(text)}
          className={cx('whitespace-pre-line', theirs ? theirBubble : ourBubble)}
        >
          {mixed(shown ?? text)}
        </p>
        <div className="flex flex-wrap items-center gap-x-2 text-xs text-secondary">
          <p>
            {(agent?.name ?? person) && <>{agent?.name ?? person} · </>}
            {from === 'you' && <span className="sr-only">{t('ui.talk.you')} </span>}
            <time dateTime={at.toISOString()}>
              <bdi>{formatTime(at, t.locale, zone)}</bdi>
            </time>
          </p>
          {state && !failed && <p role="status">{t(`ui.talk.${state as 'sent'}`)}</p>}
          {state === 'sending' && onUndo && (
            <Button
              variant="quiet"
              className="text-accent"
              busy={busy}
              onClick={() => act(() => onUndo(id))}
            >
              <Undo2 aria-hidden />
              {t('ui.undo')}
            </Button>
          )}
        </div>
        {(failed ?? problem) && (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-danger">
            <CircleAlert aria-hidden className="size-4 shrink-0" />
            <p>
              {failed && !problem && <strong>{t('ui.talk.failed')}: </strong>}
              {problem ?? failed}
            </p>
            {failed && onRetry && (
              <Button busy={busy} onClick={() => act(() => onRetry(id))}>
                {t('ui.retry')}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
