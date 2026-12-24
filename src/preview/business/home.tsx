'use client';

import { ChevronLeft, PackagePlus, CalendarPlus, UserRoundPlus } from 'lucide-react';
import NextLink from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { Seal } from '@/components/agents/seal';
import { WaitingCount, WaitingDot } from '@/components/agents/waiting';
import { SlipSkeleton } from '@/components/approval/approval-slip';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { Meter } from '@/components/ui/meter';
import { Skeleton } from '@/components/ui/skeleton';
import { MixedText } from '@/components/ui/values';
import { WithState } from '@/components/ui/with-state';
import { useT } from '@/lib/i18n/client';
import { add } from '@/lib/money';
import { formatDay } from '@/lib/time';
import { business } from '@/messages/preview';
import { fill, Rich } from '../parts/text';
import { fa, GOAL, moneyText, sales, TODAY, toman } from './data';
import { AddMeeting, AddPerson } from './forms';
import { hrefOf } from './names';
import { BusinessSlip } from './slip';
import { useBusiness } from './store';

const text = business.home;

export function Home() {
  const t = useT();
  const router = useRouter();
  const shop = useBusiness();
  const { state, load, here, hello } = shop;
  if (state === 'empty') return <FirstDay />;
  return (
    <div className="grid gap-x-16 gap-y-7 max-lg:-mt-2 lg:grid-cols-[minmax(0,1fr)_16rem] lg:gap-y-10">
      <header className="grid gap-3 lg:col-span-2 lg:gap-5">
        <div>
          <p className="text-sm text-secondary">{formatDay(TODAY, 'fa', 'long')}</p>
          <h1 className="text-xl lg:text-2xl">{hello}</h1>
        </div>
        {state === 'normal' || state === 'busy' ? <Report /> : null}
        <Quick />
      </header>
      <WithState
        t={t}
        state={load(() => router.replace(hrefOf({ ...here, state: 'normal' })))}
        loading={
          <div className="grid gap-10 lg:col-span-2">
            <SlipSkeleton />
            <Skeleton className="h-24 w-full" />
          </div>
        }
      >
        <Decisions />
        <Beside />
      </WithState>
    </div>
  );
}

/** Two things that people do many times a day, one tap away. */
function Quick() {
  const { trade, words, to } = useBusiness();
  return (
    <div role="group" aria-label={text.quick} className="flex flex-wrap gap-2 max-sm:w-full">
      <AddPerson
        trigger={
          <Button className="max-sm:grow">
            <UserRoundPlus aria-hidden />
            {words.add}
          </Button>
        }
      />
      {trade === 'shop' ? (
        <ButtonLink href={to('orders', 'new')} className="max-sm:grow">
          <PackagePlus aria-hidden />
          {words.make}
        </ButtonLink>
      ) : (
        <AddMeeting
          trigger={
            <Button className="max-sm:grow">
              <CalendarPlus aria-hidden />
              {words.make}
            </Button>
          }
        />
      )}
    </div>
  );
}

const InlineLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <TextLink href={href} className="inline-block py-0.5">
    {children}
  </TextLink>
);

/** Three sentences: yesterday, who waits for an answer, what waits for a decision. */
function Report() {
  const t = useT();
  const { yesterday, waitingTalks, waitingSlips, to } = useBusiness();
  const [talks, slips] = [waitingTalks.length, waitingSlips.length];
  return (
    <div className="max-w-3xl text-md leading-body lg:text-lg lg:leading-body">
      <p>
        {yesterday}{' '}
        {talks === 0 ? (
          text.talksNone
        ) : (
          <Rich
            text={text.talks}
            t={t}
            values={{
              link: (
                <InlineLink href={to('messages')}>
                  {fill(text.talksLink, fa, { count: talks })}
                </InlineLink>
              ),
            }}
          />
        )}{' '}
        {slips === 0 ? (
          text.slipsNone
        ) : (
          <Rich
            text={text.slips}
            t={t}
            values={{
              link: (
                <InlineLink href={to('approvals')}>
                  {fill(text.slipsLink, fa, { count: slips })}
                </InlineLink>
              ),
            }}
          />
        )}
      </p>
    </div>
  );
}

const SHOWN = 4;
/** Of the team, who needs the owner first. The others are one tap away. */
const TEAM_SHOWN = 3;

function Decisions() {
  const { waitingSlips, decidedSlips, to, agentOf } = useBusiness();
  const [first, ...others] = waitingSlips;
  const [latest] = decidedSlips;
  return (
    <section className="grid content-start gap-8">
      <h2 className="sr-only">{text.waiting}</h2>
      {/* One list with keys: an answered slip becomes its result in the same place. */}
      {[latest, first].map((slip) => slip && <BusinessSlip key={slip.id} slip={slip} level={3} />)}
      {!first && <p className="text-secondary">{text.noWaiting}</p>}
      {others.length > 0 && (
        <section className="grid gap-1">
          <h3 className="text-sm font-medium text-secondary">{text.others}</h3>
          <ul className="divide-y divide-border">
            {others.slice(0, SHOWN).map((slip) => (
              <li key={slip.id}>
                <NextLink
                  href={to('approvals', slip.id)}
                  className="flex min-h-12 items-center gap-3 py-2 hover:text-accent"
                >
                  <WaitingDot />
                  <span className="grow">{slip.topic}</span>
                  <span className="text-sm text-secondary">{agentOf(slip.agent).name}</span>
                  <ChevronLeft aria-hidden className="size-4 text-muted ltr:-scale-x-100" />
                </NextLink>
              </li>
            ))}
          </ul>
          {others.length > SHOWN && (
            <p>
              <TextLink href={to('approvals')} className="inline-flex min-h-control items-center">
                {text.all}
              </TextLink>
            </p>
          )}
        </section>
      )}
    </section>
  );
}

function Beside() {
  const { tasks, isDone, finish, agents, needsOf, to } = useBusiness();
  const team = [...agents]
    .sort((one, other) => Number(needsOf(other.id) > 0) - Number(needsOf(one.id) > 0))
    .slice(0, TEAM_SHOWN);
  return (
    <div className="grid content-start gap-10">
      <section className="grid gap-2">
        <h2 className="text-md">{text.tasks}</h2>
        <ul className="divide-y divide-border">
          {tasks.map((task) => (
            <li key={task.id}>
              <label className="flex min-h-control items-start gap-3 py-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={isDone(task.id)}
                  onChange={(event) => finish(task.id, event.target.checked)}
                  className="mt-0.5 size-5 shrink-0 accent-action"
                />
                <span className={isDone(task.id) ? 'text-secondary line-through' : undefined}>
                  <MixedText>{task.text}</MixedText>
                  <span className="block text-secondary">{task.time}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        {tasks.every(({ id }) => isDone(id)) && (
          <p className="text-sm text-secondary">{text.allDone}</p>
        )}
      </section>
      <Pulse />
      <section className="grid gap-2">
        <h2 className="text-md">{text.team}</h2>
        <ul className="grid gap-1">
          {team.map((agent) => (
            <li key={agent.id}>
              <NextLink
                href={to('agents', agent.id)}
                className="-mx-2 flex min-h-control items-start gap-3 rounded-md px-2 py-2 text-sm hover:bg-surface-2"
              >
                <Seal agent={agent.id} size="sm" />
                <span className="min-w-0 grow">
                  <strong className="font-medium">{agent.name}</strong>{' '}
                  <span className="text-secondary">{agent.paused ? text.paused : agent.did}</span>
                </span>
                <WaitingCount count={needsOf(agent.id)} />
              </NextLink>
            </li>
          ))}
        </ul>
        <p>
          <TextLink href={to('agents')} className="inline-flex min-h-control items-center text-sm">
            {text.allTeam}
          </TextLink>
        </p>
      </section>
    </div>
  );
}

/** One number of today against its target. New orders count at once. */
function Pulse() {
  const { pulse, newSum, trade, to } = useBusiness();
  const sold = add(toman(sales.at(-1)! * 1000), newSum);
  const share = Number((sold.amount * 100n) / toman(GOAL * 1000).amount);
  const percent = pulse.percent ?? share;
  return (
    <section className="grid gap-2">
      <h2 className="text-md">{pulse.title}</h2>
      <p className="text-sm">
        {pulse.text ?? fill(text.sold, fa, { amount: moneyText(sold), percent })}
      </p>
      <Meter percent={percent} />
      {trade === 'shop' && (
        <p>
          <TextLink href={to('report')} className="inline-flex min-h-control items-center text-sm">
            {text.toReport}
          </TextLink>
        </p>
      )}
    </section>
  );
}

/** The first morning: nothing to report, one thing to start with. */
function FirstDay() {
  const { name, words, here, to } = useBusiness();
  return (
    <div className="grid max-w-xl gap-5 lg:pt-8">
      <p className="text-sm text-secondary">{formatDay(TODAY, 'fa', 'long')}</p>
      <h1 className="text-xl lg:text-2xl">{fill(text.firstTitle, fa, { name })}</h1>
      <p className="text-md leading-body">{fill(text.firstText, fa, { one: words.one })}</p>
      <div className="flex flex-wrap gap-2">
        <AddPerson
          trigger={
            <Button variant="primary">
              <UserRoundPlus aria-hidden />
              {words.add}
            </Button>
          }
        />
        <ButtonLink href={to('channels')}>{text.firstConnect}</ButtonLink>
        <ButtonLink variant="quiet" href={hrefOf({ ...here, state: 'normal' })}>
          {text.firstLook}
        </ButtonLink>
      </div>
      <p className="text-sm text-secondary">{text.firstNote}</p>
    </div>
  );
}
