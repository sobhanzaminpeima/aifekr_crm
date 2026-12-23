'use client';

import { House, MessagesSquare, Stamp, UserRound } from 'lucide-react';
import { useCallback, useState } from 'react';
import { CommandBox, type CommandGroup as Found } from '@/components/command/command-box';
import { useT } from '@/lib/i18n/client';
import { searchText } from '@/lib/text/normalize';
import { groups, shop, words } from '@/messages/preview';
import { shopIn } from '../data';
import { fill } from '../parts/text';
import type { GroupProps } from './group-page';

const text = groups.command;
const places: Found = {
  label: text.places,
  items: [
    { id: 'home', label: words.screens.home, icon: <House aria-hidden />, href: '/preview/a/home' },
    {
      id: 'messages',
      label: words.screens.messages,
      icon: <MessagesSquare aria-hidden />,
      href: '/preview/b/messages',
    },
    {
      id: 'approval',
      label: words.screens.approval,
      icon: <Stamp aria-hidden />,
      href: '/preview/a/approval',
    },
  ],
};
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** The box with an invented search, also for the sample of the business frame. */
export function SampleCommand({ state = 'normal' }: { state?: GroupProps['state'] }) {
  const t = useT();
  const [given, setGiven] = useState<string>();
  const search = useCallback(
    async (typed: string): Promise<Found[]> => {
      await wait(state === 'loading' ? 60_000 : 100);
      if (state === 'error') throw new Error('invented');
      const fits = (label: string) => searchText(label).includes(searchText(typed));
      const customers = shopIn(state === 'long' ? 'long' : 'normal').talks.map((talk) => ({
        id: talk.id,
        label: talk.name,
        detail: shop.talks[talk.kind].topic,
        icon: <UserRound aria-hidden />,
        href: `/preview/b/messages?talk=${talk.id}`,
      }));
      return [
        { label: text.customers, items: customers.filter(({ label }) => fits(label)) },
        { ...places, items: places.items.filter(({ label }) => fits(label)) },
      ];
    },
    [state],
  );
  return (
    <>
      <CommandBox
        start={state === 'empty' ? [] : [places]}
        onSearch={search}
        onAsk={
          state === 'forbidden'
            ? undefined
            : async (typed) => {
                if (state === 'error') return groups.problem;
                setGiven(typed);
              }
        }
        className="lg:w-full"
      />
      <p role="status" className="text-sm text-secondary empty:hidden">
        {given && fill(text.given, t, { text: given })}
      </p>
    </>
  );
}

export const CommandGroup = ({ state }: GroupProps) => (
  <div className="grid max-w-xl justify-items-start gap-4">
    <p>{text.text}</p>
    <SampleCommand state={state} />
  </div>
);
