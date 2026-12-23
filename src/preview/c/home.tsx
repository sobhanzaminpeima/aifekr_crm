'use client';

import { ChevronLeft } from 'lucide-react';
import NextLink from 'next/link';
import { cx } from '@/components/ui/cx';
import { shop, words } from '@/messages/preview';
import type { Slip } from '../data';
import { Ask } from '../parts/ask';
import { Did, Report, Sales, SideTitle, Tasks, Today } from '../parts/home';
import { agentTone, Seal } from '@/components/agents/seal';
import { Clock } from '../parts/text';
import { useSlip } from '../parts/use-slip';
import { SlipResult } from '../parts/slip';
import { WaitingDot } from '@/components/agents/waiting';
import { useShop } from '../use-shop';
import { useView } from '../view-context';
import { useWork } from '../work';
import { LaneSlipC } from './slip';
import { TeamStrip, useTeam } from './team';

const text = words.home;

/** The desk of the team: every colleague has a lane with what was done and what is needed. */
export function HomeC() {
  const team = useTeam();
  const { slips } = useShop();
  const { decisions } = useWork();
  const first = slips.find(({ id }) => !decisions[id]);
  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 pt-5 pb-10 @4xl:grid-cols-[minmax(0,1fr)_17rem] @4xl:gap-8 @4xl:px-8 @4xl:pt-8">
      <header className="grid gap-3 @4xl:col-span-2 @4xl:grid-cols-[15rem_minmax(0,1fr)_17rem] @4xl:gap-8">
        <div>
          <h1 className="text-xl">{text.hello}</h1>
          <p className="text-sm text-secondary">
            <Today />
          </p>
        </div>
        <TeamStrip className="@4xl:hidden" />
        <Report className="text-md leading-body" />
        <Ask />
      </header>

      <section aria-label={words.team.title} className="grid content-start gap-3">
        {team.map((agent) => (
          <section
            key={agent.id}
            className="grid overflow-clip rounded-lg border border-border bg-surface-1 @4xl:grid-cols-[11rem_minmax(0,1fr)]"
          >
            <header
              className={cx(
                'flex items-center gap-3 px-4 py-3 @4xl:flex-col @4xl:items-start @4xl:gap-2',
                agentTone[agent.id],
              )}
            >
              <Seal agent={agent.id} size="lg" />
              <div>
                <h2 className="text-md text-primary">{shop.agents[agent.id].name}</h2>
                <p className="text-xs text-secondary">{shop.agents[agent.id].job}</p>
              </div>
            </header>
            <div className="grid content-center gap-3 p-4">
              <p className="text-sm">
                <span className="text-secondary">
                  <Clock time={agent.time} /> ·{' '}
                </span>
                <Did agent={agent} />
              </p>
              {agent.id === 'responder' && <HandedOver />}
              {slips
                .filter((slip) => slip.agent === agent.id)
                .map((slip) =>
                  slip === first ? (
                    <LaneSlipC key={slip.id} slip={slip} />
                  ) : (
                    <ShortSlipC key={slip.id} slip={slip} />
                  ),
                )}
            </div>
          </section>
        ))}
      </section>

      <div className="grid content-start gap-6">
        <section className="grid gap-2">
          <SideTitle>{text.tasks}</SideTitle>
          <Tasks className="divide-y divide-border" />
        </section>
        <section className="grid gap-2">
          <SideTitle>{text.sales}</SideTitle>
          <Sales />
        </section>
      </div>
    </div>
  );
}

const rowClass =
  'flex min-h-control items-center gap-3 border-t border-border py-1.5 hover:text-accent';

function HandedOver() {
  const { to } = useView();
  const { waitingTalks } = useShop();
  return (
    <ul>
      {waitingTalks.slice(0, 3).map((talk) => (
        <li key={talk.id}>
          <NextLink href={to('messages', { talk: talk.id })} className={rowClass}>
            <WaitingDot />
            <span className="min-w-0 grow">
              <span className="font-medium">{talk.name}</span>{' '}
              <span className="text-sm text-secondary">{shop.talks[talk.kind].topic}</span>
            </span>
            <ChevronLeft aria-hidden className="size-4 shrink-0 text-muted ltr:-scale-x-100" />
          </NextLink>
        </li>
      ))}
    </ul>
  );
}

function ShortSlipC({ slip }: { slip: Slip }) {
  const { to } = useView();
  const card = useSlip(slip);
  if (card.decision) {
    return <SlipResult card={card} className="border-t border-border pt-3" />;
  }
  return (
    <NextLink href={to('approval', { slip: slip.id })} className={rowClass}>
      <WaitingDot />
      <span className="grow font-medium">{card.ask}</span>
      <ChevronLeft aria-hidden className="size-4 shrink-0 text-muted ltr:-scale-x-100" />
    </NextLink>
  );
}
