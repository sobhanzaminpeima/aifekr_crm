'use client';

import { ArrowRight } from 'lucide-react';
import NextLink from 'next/link';
import { cx } from '@/components/ui/cx';
import { useT } from '@/lib/i18n/client';
import { words } from '@/messages/preview';
import type { Talk } from '../data';
import { Answering, Composer, ReplyState } from '../parts/composer';
import { CustomerDrawer, CustomerFacts } from '../parts/customer';
import { Clock, Rich } from '../parts/text';
import { useScrollToEnd } from '../parts/use-scroll';
import { useTalk } from '../parts/use-talk';
import { useChosenTalk } from '../use-chosen';
import { useShop } from '../use-shop';
import { useView } from '../view-context';
import { Chat, Mine, ours, Said, theirs } from './chat';
import { Column, ColumnTitle, TalkRow } from './list';

const text = words.talks;

export function MessagesB() {
  const { talks } = useShop();
  const { chosen, isOpen } = useChosenTalk();
  return (
    <div className="flex h-full">
      <Column hidden={isOpen}>
        <ColumnTitle level={isOpen ? 2 : 1}>{words.screens.messages}</ColumnTitle>
        <ul>
          {talks.map((talk) => (
            <TalkRow key={talk.id} talk={talk} current={talk === chosen} />
          ))}
        </ul>
      </Column>
      <div className={cx('min-w-0 grow @4xl:flex', isOpen ? 'flex' : 'hidden')}>
        {chosen && <ThreadB key={chosen.id} talk={chosen} />}
      </div>
    </div>
  );
}

function ThreadB({ talk }: { talk: Talk }) {
  const t = useT();
  const { to, talk: opened } = useView();
  const card = useTalk(talk);
  const { about } = card;
  const end = useScrollToEnd(card.reply);
  const Title = opened ? 'h1' : 'h2';
  return (
    <>
      <div className="flex min-w-0 grow flex-col">
        <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-border px-2 py-1 @4xl:px-8">
          <NextLink
            href={to('messages')}
            aria-label={text.back}
            title={text.back}
            className="grid size-control shrink-0 place-items-center text-secondary @4xl:hidden"
          >
            <ArrowRight aria-hidden className="size-5 ltr:-scale-x-100" />
          </NextLink>
          <div className="min-w-0 grow">
            <Title className="line-clamp-2 text-md">{talk.name}</Title>
            <p className="truncate text-xs text-secondary">
              {[about.channel, about.topic, 'mood' in about && about.mood]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <CustomerDrawer card={card} className="px-2 @4xl:hidden" />
        </header>
        <Answering card={card} className="shrink-0 border-b border-border px-3 py-1 @4xl:px-8" />
        <Chat label={text.list}>
          {talk.lines.map((line) => {
            const content = <Rich text={line.text} t={t} />;
            const time = <Clock time={line.time} />;
            const key = line.time + line.text;
            if (line.from === 'customer') {
              return (
                <div key={key} className="grid max-w-[85%] justify-items-start gap-1 @4xl:max-w-xl">
                  <p className={theirs}>{content}</p>
                  <p className="text-xs text-secondary">{time}</p>
                </div>
              );
            }
            if (line.from === 'you') {
              return (
                <Mine key={key}>
                  <p className={ours}>{content}</p>
                  <p className="text-xs text-secondary">{time}</p>
                </Mine>
              );
            }
            return (
              <div key={key} className="ms-auto max-w-[90%] @4xl:max-w-xl">
                <Said from="responder" name={time}>
                  <p className={ours}>{content}</p>
                </Said>
              </div>
            );
          })}
          {card.reply && (
            <div
              data-focus={`reply ${talk.id}`}
              tabIndex={-1}
              className="proto-arrive outline-none"
            >
              <Mine>
                <p className={ours}>{card.reply.text}</p>
                <ReplyState card={card} />
              </Mine>
            </div>
          )}
          <div ref={end} />
        </Chat>
        <Composer card={card} look="bar" />
      </div>
      <aside
        aria-label={text.customer}
        className="hidden w-72 shrink-0 content-start gap-5 overflow-y-auto border-s border-border p-5 @4xl:grid"
      >
        <h2 className="text-md">{text.customer}</h2>
        <CustomerFacts card={card} className="grid gap-4" />
      </aside>
    </>
  );
}
