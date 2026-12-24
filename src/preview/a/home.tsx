'use client';

import { ChevronLeft } from 'lucide-react';
import NextLink from 'next/link';
import { shop, words } from '@/messages/preview';
import { agents } from '../data';
import { Ask } from '../parts/ask';
import { Did, Report, Sales, SideTitle, Tasks, Today } from '../parts/home';
import { WaitingDot } from '@/components/agents/waiting';
import { useShop } from '../use-shop';
import { useView } from '../view-context';
import { ResultA, SlipA } from './slip';

const text = words.home;

export function HomeA() {
  const { waitingSlips, latest } = useShop();
  const [first] = waitingSlips;
  return (
    <div className="mx-auto grid max-w-5xl gap-x-20 gap-y-10 px-5 pt-6 pb-12 @4xl:grid-cols-[minmax(0,1fr)_15rem] @4xl:gap-y-14 @4xl:px-12 @4xl:pt-12">
      <header className="grid gap-4 @4xl:col-span-2 @4xl:max-w-3xl">
        <div>
          <p className="text-sm text-secondary">
            <Today />
          </p>
          <h1 className="text-xl @4xl:text-2xl">{text.hello}</h1>
        </div>
        <Report className="text-md leading-body @4xl:text-lg" />
        <Ask className="@4xl:max-w-md" />
      </header>

      <section className="grid content-start gap-8">
        <h2 className="sr-only">{text.waiting}</h2>
        {latest && <ResultA key={latest.id} slip={latest} />}
        {first ? <SlipA key={first.id} slip={first} /> : <p>{text.noWaiting}</p>}
        <Others />
      </section>

      <div className="grid content-start gap-10">
        <section className="grid gap-2">
          <SideTitle>{text.tasks}</SideTitle>
          <Tasks className="divide-y divide-border" />
        </section>
        <section className="grid gap-2">
          <SideTitle>{text.sales}</SideTitle>
          <Sales />
        </section>
        <section className="grid gap-2">
          <SideTitle>{text.team}</SideTitle>
          <ul className="grid gap-3 text-sm">
            {agents.map((agent) => (
              <li key={agent.id}>
                <strong className="font-medium">{shop.agents[agent.id].name}</strong>{' '}
                <span className="text-secondary">
                  <Did agent={agent} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

const SHOWN = 4;

/** What comes after the first slip, only as names. */
function Others() {
  const { to } = useView();
  const { waitingSlips } = useShop();
  const others = waitingSlips.slice(1);
  if (others.length === 0) return null;
  return (
    <section className="grid gap-1">
      <h3 className="text-sm font-medium text-secondary">{text.others}</h3>
      <ul className="divide-y divide-border">
        {others.slice(0, SHOWN).map((slip) => (
          <li key={slip.id}>
            <NextLink
              href={to('approval', { slip: slip.id })}
              className="flex min-h-12 items-center gap-3 hover:text-accent"
            >
              <WaitingDot />
              <span className="grow">{shop.slips[slip.kind].topic}</span>
              <span className="text-sm text-secondary">{shop.agents[slip.agent].name}</span>
              <ChevronLeft aria-hidden className="size-4 text-muted ltr:-scale-x-100" />
            </NextLink>
          </li>
        ))}
      </ul>
      {others.length > SHOWN && (
        <NextLink
          href={to('approval')}
          className="flex min-h-control w-fit items-center font-medium text-accent underline underline-offset-4"
        >
          {text.allSlips}
        </NextLink>
      )}
    </section>
  );
}
