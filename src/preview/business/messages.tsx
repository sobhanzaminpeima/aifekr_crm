'use client';

import { ArrowRight, UserRound } from 'lucide-react';
import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { cx } from '@/components/ui/cx';
import { Drawer } from '@/components/ui/overlay';
import { MixedText } from '@/components/ui/values';
import { Answering, CannotAnswer, Composer } from '@/components/talk/composer';
import { Conversation } from '@/components/talk/conversation';
import { TalkList } from '@/components/talk/talk-list';
import { useComposer } from '@/components/talk/use-composer';
import { dayIn, formatDay, formatTime } from '@/lib/time';
import { business } from '@/messages/preview';
import { NOW, ZONE } from '../data';
import { fill } from '../parts/text';
import { fa, TODAY, type Person, type Talk } from './data';
import { Page } from './gate';
import { hrefOf } from './names';
import { useBusiness } from './store';

const text = business.talks;

/** The list, the conversation and the customer side by side; on a phone one after the other. */
export function Messages() {
  const router = useRouter();
  const shop = useBusiness();
  const { talks, id, state, load, here, to } = shop;
  const chosen = talks.find((talk) => talk.id === id);
  // Where there is room, the first one that waits is open without a choice. It stays after an answer.
  const [first] = useState(shop.waitingTalks[0]?.id);
  const open = chosen ?? talks.find((talk) => talk.id === first) ?? talks[0];
  // On a phone only one of the two is there, and each needs the title of the page.
  const ListTitle = chosen ? 'h2' : 'h1';
  const known = state === 'normal' || state === 'busy';
  if (!known) {
    return (
      <div className="px-4 py-6 lg:px-12">
        <Page
          title={business.screens.messages}
          empty={
            state === 'empty' && {
              title: fa('ui.talk.noneTitle'),
              text: text.emptyText,
              action: (
                <ButtonLink variant="primary" href={to('channels')}>
                  {text.connect}
                </ButtonLink>
              ),
            }
          }
        >
          {null}
        </Page>
      </div>
    );
  }
  return (
    <div className="@container flex min-h-0 grow border-t border-border">
      <div
        className={cx(
          'w-full overflow-y-auto @4xl:block @4xl:w-76 @4xl:shrink-0 @4xl:border-e @4xl:border-border',
          chosen && 'hidden',
        )}
      >
        <ListTitle className="flex min-h-14 items-center border-b border-border px-4 text-lg">
          {business.screens.messages}
        </ListTitle>
        <TalkList
          current={open?.id}
          state={load(() => router.replace(hrefOf({ ...here, state: 'normal' })))}
          talks={talks.map((talk) => {
            const last = shop.messagesOf(talk).at(-1)!;
            const day = dayIn(last.at, ZONE);
            return {
              id: talk.id,
              name: shop.nameOf(talk.id),
              href: to('messages', talk.id),
              last: last.text,
              when: day === TODAY ? formatTime(last.at, 'fa', ZONE) : shortDay(day),
              mark: shop.personOf(talk.id)?.unhappy && <Badge tone="warning">{text.mood}</Badge>,
              waits: shop.turnOf(talk) === 'you',
            };
          })}
        />
      </div>
      <div className={cx('min-w-0 grow @4xl:flex', chosen ? 'flex' : 'hidden')}>
        {open && <Thread key={open.id} talk={open} level={chosen ? 1 : 2} />}
      </div>
    </div>
  );
}

/** «۱۸ آذر»: in a narrow list the year says nothing new. */
const shortDay = (day: ReturnType<typeof dayIn>) =>
  formatDay(day, 'fa').split(' ').slice(0, 2).join(' ');

function Thread({ talk, level }: { talk: Talk; level: 1 | 2 }) {
  const Title = level === 1 ? 'h1' : 'h2';
  const shop = useBusiness();
  const { to, turnOf, isMine, infoOf, agents, words } = shop;
  const person = shop.personOf(talk.id)!;
  const agent = infoOf('responder');
  const paused = agents.find(({ id }) => id === 'responder')!.paused;
  const mine = isMine(talk) || paused;
  const turn = turnOf(talk);
  const messages = shop.messagesOf(talk);
  const draft = talk.draft && !mine && turn === 'you' ? talk.draft : undefined;
  const { composer, putBack } = useComposer({
    draft: draft ? { agent, text: draft, why: talk.why } : undefined,
    onSend: async ({ text: words }) => shop.reply(talk.id, words),
  });
  const about = fill(text.about, fa, { one: words.one });
  return (
    <>
      <div className="flex min-w-0 grow flex-col">
        <header className="flex min-h-14 shrink-0 items-center gap-1 border-b border-border px-2 py-1 @4xl:px-6">
          <NextLink
            href={to('messages')}
            aria-label={text.back}
            title={text.back}
            className="grid size-control shrink-0 place-items-center text-secondary @4xl:hidden"
          >
            <ArrowRight aria-hidden className="size-5 ltr:-scale-x-100" />
          </NextLink>
          <div className="min-w-0 grow">
            <Title className="line-clamp-2 text-md">{person.name}</Title>
            <p className="truncate text-xs text-secondary">
              {person.channel} · {talk.topic}
            </p>
          </div>
          <div className="shrink-0 @6xl:hidden">
            <Drawer
              title={about}
              trigger={
                <Button variant="quiet" className="px-2">
                  <UserRound aria-hidden />
                  <span className="@max-xs:sr-only">{words.one}</span>
                </Button>
              }
            >
              <PersonCard person={person} />
            </Drawer>
          </div>
        </header>
        <Answering
          agent={agent}
          who={mine || (turn === 'you' && !draft) ? 'you' : draft ? 'draft' : 'agent'}
          // No choice where nothing would change: a stopped agent, or one that has no answer.
          onChange={
            !paused && (isMine(talk) || turn !== 'you' || draft !== undefined)
              ? (next) => shop.answerMyself(talk.id, next)
              : undefined
          }
          className="shrink-0 border-b border-border px-3 py-1 @4xl:px-6"
        />
        <Conversation
          messages={messages}
          zone={ZONE}
          now={NOW}
          onUndo={async (id) => {
            const taken = shop.takeReplyBack(talk.id, id);
            if (taken) putBack(taken);
          }}
        />
        {shop.state === 'forbidden' ? (
          <CannotAnswer />
        ) : (
          <Composer
            {...composer}
            unsure={
              turn === 'you' && !talk.draft && !isMine(talk)
                ? { agent, why: talk.why ?? business.talks.unsureWhy }
                : undefined
            }
          />
        )}
      </div>
      <aside
        aria-label={about}
        className="hidden w-72 shrink-0 content-start gap-5 overflow-y-auto border-s border-border p-5 @6xl:grid"
      >
        <h2 className="text-md">{person.name}</h2>
        <PersonCard person={person} />
      </aside>
    </>
  );
}

/** What helps while answering: the next step and the facts of the person. */
function PersonCard({ person }: { person: Person }) {
  const { to } = useBusiness();
  const facts = [
    ...(person.next ? [{ label: fa('ui.customer.next'), value: person.next.text }] : []),
    { label: business.person.city, value: person.city },
    ...person.details,
  ];
  return (
    <>
      <dl className="grid gap-4 text-sm">
        {facts.map(({ label, value }) => (
          <div key={label}>
            <dt className="text-secondary">{label}</dt>
            <dd className="font-medium">
              <MixedText>{value}</MixedText>
            </dd>
          </div>
        ))}
      </dl>
      <ButtonLink href={to('customers', person.id)}>{text.page}</ButtonLink>
    </>
  );
}
