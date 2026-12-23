'use client';

import { ArrowRight } from 'lucide-react';
import NextLink from 'next/link';
import { cx } from '@/components/ui/cx';
import { useT } from '@/lib/i18n/client';
import { shop, words } from '@/messages/preview';
import type { Talk } from '../data';
import { Answering, Composer, ReplyState } from '../parts/composer';
import { CustomerDrawer, CustomerFacts, Mood } from '../parts/customer';
import { agentTone, Seal } from '@/components/agents/seal';
import { Clock, Rich } from '../parts/text';
import { useTalk } from '../parts/use-talk';
import { WaitingCount, WaitingText } from '@/components/agents/waiting';
import { useChosenTalk } from '../use-chosen';
import { useShop } from '../use-shop';
import { useView } from '../view-context';

const text = words.talks;

export function MessagesC() {
  const { chosen, isOpen } = useChosenTalk();
  return (
    <div className="flex h-full">
      <div
        className={cx(
          'w-full overflow-y-auto p-4 @4xl:block @4xl:w-80 @4xl:shrink-0 @4xl:pe-0',
          isOpen && 'hidden',
        )}
      >
        <GroupsC chosen={chosen} isOpen={isOpen} />
      </div>
      <div className={cx('min-w-0 grow overflow-y-auto @4xl:block', !isOpen && 'hidden')}>
        {chosen && <ThreadC key={chosen.id} talk={chosen} />}
      </div>
    </div>
  );
}

/** Grouped by who has to answer: you, the agent, nobody. */
function GroupsC({ chosen, isOpen }: { chosen?: Talk; isOpen: boolean }) {
  const { to } = useView();
  const { talks, turnOf } = useShop();
  const [Title, Group] = isOpen ? (['h2', 'h3'] as const) : (['h1', 'h2'] as const);
  return (
    <div className="grid gap-5">
      <Title className="text-xl">{words.screens.messages}</Title>
      {(['you', 'agent', 'done'] as const).map((turn) => {
        const group = talks.filter((talk) => turnOf(talk) === turn);
        if (group.length === 0) return null;
        return (
          <section key={turn} className="grid gap-2">
            <Group className="flex items-center gap-2 text-sm font-medium">
              {turn === 'agent' && <Seal agent="responder" size="sm" />}
              {turn === 'you' ? <WaitingText>{text.groups.you}</WaitingText> : text.groups[turn]}
              {turn === 'you' && <WaitingCount count={group.length} />}
            </Group>
            <ul className="overflow-hidden rounded-lg border border-border bg-surface-1">
              {group.map((talk) => (
                <li key={talk.id} className="border-b border-border last:border-b-0">
                  <NextLink
                    href={to('messages', { talk: talk.id })}
                    aria-current={talk === chosen ? 'true' : undefined}
                    className="block px-4 py-3 -outline-offset-2 hover:bg-surface-2 @4xl:aria-[current]:bg-surface-2"
                  >
                    <span className="flex items-baseline gap-2">
                      <strong className="line-clamp-2 grow font-medium">{talk.name}</strong>
                      <span className="text-xs whitespace-nowrap text-secondary">
                        {shop.talks[talk.kind].time}
                      </span>
                    </span>
                    <span className="flex items-center gap-2 text-sm text-secondary">
                      {shop.talks[talk.kind].topic}
                      <Mood talk={talk} />
                    </span>
                  </NextLink>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function ThreadC({ talk }: { talk: Talk }) {
  const t = useT();
  const { to, talk: opened } = useView();
  const card = useTalk(talk);
  const { about } = card;
  const Title = opened ? 'h1' : 'h2';
  const said = 'grid w-fit max-w-[88%] gap-1 rounded-lg px-4 py-3 text-md @4xl:max-w-xl';
  return (
    <div className="mx-auto grid max-w-4xl gap-4 p-4 pb-10 @4xl:p-8">
      <header className="grid gap-3 rounded-lg border border-border bg-surface-1 p-3 @4xl:p-5">
        <div className="flex items-center gap-2">
          <NextLink
            href={to('messages')}
            aria-label={text.back}
            title={text.back}
            className="grid size-control shrink-0 place-items-center text-secondary @4xl:hidden"
          >
            <ArrowRight aria-hidden className="size-5 ltr:-scale-x-100" />
          </NextLink>
          <div className="min-w-0 grow">
            <Title className="line-clamp-3 text-lg">{talk.name}</Title>
            <p className="text-xs text-secondary @4xl:text-sm">
              {[about.channel, about.topic, 'mood' in about && about.mood]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <CustomerDrawer card={card} className="px-2 @4xl:hidden" />
        </div>
        <CustomerFacts
          card={card}
          className="hidden grid-cols-[1.4fr_1.4fr_1.2fr_auto_auto] gap-5 border-t border-border pt-3 @4xl:grid"
        />
      </header>
      {talk.lines.map((line) => (
        <div
          key={line.time + line.text}
          className={cx('flex items-start gap-2', line.from !== 'customer' && 'justify-end')}
        >
          {line.from === 'agent' && <Seal agent="responder" size="sm" />}
          <div
            className={cx(
              said,
              line.from === 'customer' && 'border border-border bg-surface-1',
              line.from === 'agent' && agentTone.responder,
              line.from === 'you' && 'bg-surface-3',
            )}
          >
            <p className="text-primary">
              <Rich text={line.text} t={t} />
            </p>
            <p className="text-xs text-secondary">
              <Clock time={line.time} />
            </p>
          </div>
        </div>
      ))}
      {card.reply && (
        <div
          data-focus={`reply ${talk.id}`}
          tabIndex={-1}
          className="proto-arrive grid justify-items-end gap-1 outline-none"
        >
          <p className={cx(said, 'bg-surface-3')}>{card.reply.text}</p>
          <ReplyState card={card} />
        </div>
      )}
      <Composer card={card} look="paper" />
      <Answering card={card} />
    </div>
  );
}
