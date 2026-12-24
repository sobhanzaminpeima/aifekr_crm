'use client';

import { ArrowLeft, ChevronLeft } from 'lucide-react';
import NextLink from 'next/link';
import { useState } from 'react';
import { Seal } from '@/components/agents/seal';
import { SlipSkeleton } from '@/components/approval/approval-slip';
import { ButtonLink, TextLink } from '@/components/ui/button';
import { WaitingDot } from '@/components/agents/waiting';
import { business } from '@/messages/preview';
import { fill } from '../parts/text';
import { fa } from './data';
import { Missing, Page } from './gate';
import { BusinessSlip } from './slip';
import { useBusiness } from './store';

const text = business.approvals;

/** One decision at a time. The others are a list of names beside it, or below it on a phone. */
export function Approvals() {
  const { slips, waitingSlips, decidedSlips, id, to, agentOf, personOf, state } = useBusiness();
  // An answered slip stays on the screen with its result until the owner goes on.
  const [first] = useState(waitingSlips[0]?.id);
  const chosen = slips.find((slip) => slip.id === (id ?? first)) ?? (id ? undefined : slips[0]);
  if (id && !chosen && (state === 'normal' || state === 'busy')) {
    return <Missing back={to('approvals')} label={business.screens.approvals} />;
  }
  const place = waitingSlips.findIndex((slip) => slip.id === chosen?.id);
  const next = waitingSlips[place + 1] ?? waitingSlips.find((slip) => slip.id !== chosen?.id);
  const person = chosen?.person ? personOf(chosen.person) : undefined;
  const others = waitingSlips.filter((slip) => slip.id !== chosen?.id);
  const decided = decidedSlips.filter((slip) => slip.id !== chosen?.id);
  return (
    <Page
      title={business.screens.approvals}
      text={
        waitingSlips.length === 0
          ? text.none
          : place >= 0
            ? fill(text.position, fa, { at: place + 1, count: waitingSlips.length })
            : fill(business.home.slipsLink, fa, { count: waitingSlips.length })
      }
      loading={<SlipSkeleton />}
      empty={slips.length === 0 && { title: business.home.noWaiting, text: text.noneText }}
    >
      <div className="grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_18rem]">
        {chosen && (
          <div className="grid content-start gap-4">
            <BusinessSlip key={chosen.id} slip={chosen} large />
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-sm">
              <div className="flex flex-wrap gap-x-6">
                <TextLink
                  href={to('agents', chosen.agent)}
                  className="inline-flex min-h-control items-center"
                >
                  {fill(text.agent, fa, { name: agentOf(chosen.agent).name })}
                </TextLink>
                {person && (
                  <TextLink
                    href={to('customers', person.id)}
                    className="inline-flex min-h-control items-center"
                  >
                    {fill(text.who, fa, { name: person.name })}
                  </TextLink>
                )}
              </div>
              {next && (
                <ButtonLink
                  // After an answer the way on is the main thing.
                  variant={chosen.decision ? 'primary' : 'quiet'}
                  href={to('approvals', next.id)}
                >
                  {text.next}
                  <ArrowLeft aria-hidden className="ltr:-scale-x-100" />
                </ButtonLink>
              )}
            </div>
          </div>
        )}
        <div className="grid content-start gap-8">
          {others.length > 0 && <SlipList title={text.list} slips={others} waiting />}
          {decided.length > 0 && <SlipList title={text.decided} slips={decided} />}
        </div>
      </div>
    </Page>
  );
}

type SlipListProps = {
  title: string;
  slips: ReturnType<typeof useBusiness>['slips'];
  waiting?: boolean;
};

function SlipList({ title, slips, waiting }: SlipListProps) {
  const { to, agentOf } = useBusiness();
  return (
    <section className="grid gap-1">
      <h2 className="text-sm font-medium text-secondary">{title}</h2>
      <ul className="divide-y divide-border">
        {slips.map((slip) => (
          <li key={slip.id}>
            <NextLink
              href={to('approvals', slip.id)}
              className="flex min-h-14 items-center gap-3 py-2 text-sm hover:text-accent"
            >
              <Seal agent={slip.agent} size="sm" />
              <span className="min-w-0 grow">
                <span className="block font-medium">{slip.topic}</span>
                <span className="block text-secondary">
                  {waiting
                    ? agentOf(slip.agent).name
                    : slip.decision?.yes
                      ? slip.yes
                      : fa('ui.slip.reject')}
                </span>
              </span>
              {waiting && <WaitingDot />}
              <ChevronLeft aria-hidden className="size-4 shrink-0 text-muted ltr:-scale-x-100" />
            </NextLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
