'use client';

import { useEffect, useRef, useState } from 'react';
import { Conversation, type Message } from '@/components/talk/conversation';
import { Answering, CannotAnswer, Composer } from '@/components/talk/composer';
import { useComposer } from '@/components/talk/use-composer';
import { useT } from '@/lib/i18n/client';
import { groups, shop, words } from '@/messages/preview';
import { NOW, ZONE } from '../data';
import { agentInfo } from '../parts/slip';
import { fill, Rich } from '../parts/text';
import { UNDO_MS } from '../undo';
import type { GroupProps } from './group-page';

const agent = agentInfo('responder');
const { maryam, nova } = shop.talks;
const text = groups.talk;
const HOUR = 3_600_000;
const ago = (hours: number) => new Date(NOW.getTime() - hours * HOUR);

export function TalkGroup({ state, load }: GroupProps) {
  const t = useT();
  const say = (sample: string) => ({ text: fill(sample, t), shown: <Rich text={sample} t={t} /> });
  const [messages, setMessages] = useState<Message[]>(() =>
    state === 'empty'
      ? []
      : [
          { id: 'a', from: 'customer', ...say(maryam.messages.one), at: ago(26) },
          {
            id: 'b',
            from: { person: text.colleague },
            text: text.colleagueText,
            at: ago(25),
            state: 'seen',
          },
          { id: 'c', from: 'customer', ...say(maryam.messages.two), at: ago(2) },
          { id: 'd', from: { agent }, ...say(maryam.draft), at: ago(1.5), state: 'sent' },
          { id: 'e', from: 'customer', ...say(nova.messages.one), at: ago(1) },
          ...(state === 'long'
            ? [{ id: 'l', from: 'customer' as const, text: shop.long.message, at: ago(0.7) }]
            : []),
          {
            id: 'f',
            from: 'you',
            text: text.failedText,
            at: ago(0.5),
            state: { failed: text.failed },
          },
        ],
  );
  const [olderShown, setOlderShown] = useState(false);
  const [mine, setMine] = useState(false);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const running = timers.current;
    return () => running.forEach((timer) => clearTimeout(timer));
  }, []);
  const change = (id: string, next: Partial<Message>) =>
    setMessages((all) => all.map((one) => (one.id === id ? { ...one, ...next } : one)));

  function sendLater(id: string) {
    timers.current.set(
      id,
      setTimeout(() => change(id, { state: 'sent' }), UNDO_MS),
    );
  }
  const { composer, putBack } = useComposer({
    draft: mine ? undefined : { agent, text: shop.slips.silent.message, why: maryam.next },
    async onSend({ text: sent }) {
      const id = `new-${messages.length}-${timers.current.size}`;
      setMessages((all) => [...all, { id, from: 'you', text: sent, at: NOW, state: 'sending' }]);
      sendLater(id);
    },
  });
  return (
    <section
      aria-label={words.screens.messages}
      className="mx-auto flex h-150 w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-border"
    >
      <Answering
        agent={agent}
        who={mine ? 'you' : 'draft'}
        onChange={setMine}
        className="border-b border-border px-3 py-1"
      />
      <Conversation
        messages={messages}
        zone={ZONE}
        now={NOW}
        state={load}
        onUndo={async (id) => {
          const taken = messages.find((one) => one.id === id);
          clearTimeout(timers.current.get(id));
          setMessages((all) => all.filter((one) => one.id !== id));
          if (taken) putBack(taken.text);
        }}
        onRetry={async (id) => {
          change(id, { state: 'sending' });
          sendLater(id);
        }}
        onOlder={
          olderShown || state === 'empty'
            ? undefined
            : async () => {
                setOlderShown(true);
                setMessages((all) => [
                  { id: 'old', from: 'customer', text: text.older, at: ago(600) },
                  ...all,
                ]);
              }
        }
      />
      {state === 'forbidden' || state === 'long' ? <CannotAnswer /> : <Composer {...composer} />}
    </section>
  );
}
