'use client';

import { ArrowRight } from 'lucide-react';
import NextLink from 'next/link';
import { cx } from '@/components/ui/cx';
import { useT } from '@/lib/i18n/client';
import { shop, words } from '@/messages/preview';
import type { Line, Talk } from '../data';
import { Answering, Composer, ReplyState } from '../parts/composer';
import { CustomerDrawer, Mood } from '../parts/customer';
import { Clock, Rich } from '../parts/text';
import { useTalk } from '../parts/use-talk';
import { WaitingDot, WaitingText } from '@/components/agents/waiting';
import { useChosenTalk } from '../use-chosen';
import { useShop } from '../use-shop';
import { useView } from '../view-context';

const text = words.talks;

export function MessagesA() {
  const { chosen, isOpen } = useChosenTalk();
  return (
    <div className="flex h-full">
      <div
        className={cx(
          'w-full overflow-y-auto px-5 pt-6 pb-8 @4xl:block @4xl:w-80 @4xl:shrink-0 @4xl:px-4 @4xl:pt-12',
          isOpen && 'hidden',
        )}
      >
        <ListA chosen={chosen?.id} isOpen={isOpen} />
      </div>
      <div className={cx('min-w-0 grow overflow-y-auto @4xl:block', !isOpen && 'hidden')}>
        {chosen && <LetterA key={chosen.id} talk={chosen} />}
      </div>
    </div>
  );
}

function ListA({ chosen, isOpen }: { chosen?: string; isOpen: boolean }) {
  const { to } = useView();
  const { talks, turnOf } = useShop();
  const Title = isOpen ? 'h2' : 'h1';
  return (
    <>
      <Title className="px-3 pb-4 text-xl">{words.screens.messages}</Title>
      <ul className="grid gap-1">
        {talks.map((talk) => (
          <li key={talk.id}>
            <NextLink
              href={to('messages', { talk: talk.id })}
              aria-current={talk.id === chosen ? 'true' : undefined}
              className="grid gap-0.5 rounded-md px-3 py-3 hover:bg-surface-0 @4xl:aria-[current]:bg-surface-2"
            >
              <span className="flex items-baseline gap-2">
                <strong className="line-clamp-2 grow font-medium">{talk.name}</strong>
                <span className="text-xs whitespace-nowrap text-secondary">
                  {shop.talks[talk.kind].time}
                </span>
              </span>
              <span className="flex items-center gap-2 text-sm text-secondary">
                <span className="flex grow flex-wrap gap-x-2">
                  {shop.talks[talk.kind].topic}
                  <Mood talk={talk} />
                </span>
                {turnOf(talk) === 'you' && (
                  <>
                    <WaitingDot />
                    <WaitingText>{text.waiting}</WaitingText>
                  </>
                )}
              </span>
            </NextLink>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The conversation as a letter: who speaks stands beside the text, there are no bubbles. */
function LetterA({ talk }: { talk: Talk }) {
  const t = useT();
  const { to, talk: opened } = useView();
  const card = useTalk(talk);
  const Title = opened ? 'h1' : 'h2';
  const names = { customer: talk.name, agent: shop.agents.responder.name, you: text.you };
  const row = 'grid gap-x-8 gap-y-1 @4xl:grid-cols-[8rem_minmax(0,1fr)]';
  const speaker = (line: Line['from'], time: React.ReactNode) => (
    <p className="flex flex-wrap items-baseline gap-x-2 text-sm text-secondary @4xl:block">
      <strong className="font-medium text-primary @4xl:line-clamp-2">{names[line]}</strong>
      <span className="@4xl:block">{time}</span>
    </p>
  );
  return (
    <div className="mx-auto grid max-w-3xl gap-8 px-5 pt-3 pb-10 @4xl:px-8 @4xl:pt-12">
      <header>
        <div className="flex items-center gap-x-1">
          <NextLink
            href={to('messages')}
            aria-label={text.back}
            title={text.back}
            className="-ms-3 grid size-control shrink-0 place-items-center text-secondary @4xl:hidden"
          >
            <ArrowRight aria-hidden className="size-5 ltr:-scale-x-100" />
          </NextLink>
          <Title className="min-w-0 grow text-lg @4xl:text-xl">{talk.name}</Title>
          <CustomerDrawer card={card} />
        </div>
        <p className="text-sm text-secondary">
          {[card.about.channel, card.about.topic, 'mood' in card.about && card.about.mood]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </header>
      <div className="grid gap-6">
        {talk.lines.map((line) => (
          <div key={line.time + line.text} className={row}>
            {speaker(line.from, <Clock time={line.time} />)}
            <p className="text-md leading-body">
              <Rich text={line.text} t={t} />
            </p>
          </div>
        ))}
        {card.reply && (
          <div
            data-focus={`reply ${talk.id}`}
            tabIndex={-1}
            className={cx('proto-arrive outline-none', row)}
          >
            {speaker('you', text.now)}
            <div>
              <p className="text-md leading-body">{card.reply.text}</p>
              <ReplyState card={card} />
            </div>
          </div>
        )}
      </div>
      <div className="grid gap-4">
        <Composer card={card} look="sheet" />
        <Answering card={card} />
      </div>
    </div>
  );
}
