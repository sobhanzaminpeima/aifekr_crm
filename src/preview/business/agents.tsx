'use client';

import { Pause, Play } from 'lucide-react';
import NextLink from 'next/link';
import { Seal } from '@/components/agents/seal';
import { WaitingCount, WaitingDot } from '@/components/agents/waiting';
import { Chart } from '@/components/report/chart';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink, TextLink } from '@/components/ui/button';
import { RadioGroup } from '@/components/ui/choice';
import { EmptyState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { MixedText } from '@/components/ui/values';
import { formatNumber } from '@/lib/text/digits';
import { addDays, weekdayName } from '@/lib/time';
import { business } from '@/messages/preview';
import { fill } from '../parts/text';
import { fa, TODAY, type Agent, type AgentId } from './data';
import { Missing, Page } from './gate';
import { useBusiness, type Level } from './store';

const text = business.agents;

export function Agents() {
  const { agents, needsOf, to } = useBusiness();
  return (
    <Page title={business.screens.agents} text={text.text}>
      <ul className="grid gap-x-10 lg:grid-cols-2">
        {agents.map((agent) => {
          const needs = needsOf(agent.id);
          return (
            <li key={agent.id} className="border-b border-border">
              <NextLink
                href={to('agents', agent.id)}
                className="flex h-full items-start gap-4 py-4 hover:text-accent"
              >
                <Seal agent={agent.id} />
                <span className="grid min-w-0 grow gap-0.5">
                  <strong className="text-md font-medium">{agent.name}</strong>
                  <span className="text-sm text-secondary">{agent.job}</span>
                  <span className="text-sm">
                    {agent.paused ? text.paused : needs > 0 ? text.needs : text.noNeed}
                  </span>
                </span>
                <WaitingCount count={needs} />
              </NextLink>
            </li>
          );
        })}
      </ul>
    </Page>
  );
}

/** What the owner has changed of its work. A zero is not worth a word. */
const yoursOf = ({ edited, refused }: Agent): string =>
  fill(
    text.yours[edited && refused ? 'both' : edited ? 'edited' : refused ? 'refused' : 'none'],
    fa,
    { edited, refused },
  );

const LEVELS = ['watch', 'ask', 'alone'] as const satisfies readonly Level[];

/** One colleague: what it does, what it may do, what it has done, and what it needs from you. */
export function AgentPage({ id }: { id: AgentId }) {
  const shop = useBusiness();
  const toast = useToast();
  const { agents, to, needsOf, waitingSlips, waitingTalks, state } = shop;
  const agent = agents.find((one) => one.id === id);
  if (!agent) return <Missing back={to('agents')} label={text.back} />;
  const { name, week, paused } = agent;
  const needs = needsOf(id);
  const slips = waitingSlips.filter((slip) => slip.agent === id);
  const stop = (next: boolean) => {
    shop.pause(id, next);
    toast({
      text: fill(next ? text.stopped : text.started, fa, { name }),
      action: { label: fa('ui.undo'), onSelect: () => shop.pause(id, !next) },
    });
  };
  return (
    <Page title={name} ownTitle>
      <div className="grid gap-x-16 gap-y-10 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <div className="grid content-start gap-5">
          <header className="flex items-center gap-4">
            <Seal agent={id} size="lg" />
            <div className="grid gap-1">
              <h1 className="text-xl">{name}</h1>
              {paused && (
                <p>
                  <Badge tone="warning">{text.paused}</Badge>
                </p>
              )}
            </div>
          </header>
          <p>{agent.job}</p>
          <dl className="grid gap-3 text-sm">
            {(
              [
                [text.today, state === 'empty' ? text.empty : agent.did],
                [text.alone, agent.alone],
                [text.asks, agent.asks],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt className="text-secondary">{label}</dt>
                <dd>
                  <MixedText>{value}</MixedText>
                </dd>
              </div>
            ))}
          </dl>
          <div className="grid justify-items-start gap-2">
            <Button onClick={() => stop(!paused)}>
              {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
              {paused ? text.start : fill(text.stop, fa, { name })}
            </Button>
            {!paused && <p className="text-sm text-secondary">{text.stopText}</p>}
          </div>
        </div>
        <div className="grid content-start gap-10">
          {needs > 0 && (
            <section className="grid gap-1">
              <h2 className="text-lg">{text.waiting}</h2>
              <ul className="divide-y divide-border">
                {slips.map((slip) => (
                  <li key={slip.id}>
                    <NextLink
                      href={to('approvals', slip.id)}
                      className="flex min-h-14 items-center gap-3 py-2 hover:text-accent"
                    >
                      <WaitingDot />
                      {slip.topic}
                    </NextLink>
                  </li>
                ))}
              </ul>
              {id === 'responder' && waitingTalks[0] && (
                <p>
                  <ButtonLink variant="primary" href={to('messages', waitingTalks[0].id)}>
                    {fill(text.answer, fa, { count: waitingTalks.length })}
                  </ButtonLink>
                </p>
              )}
            </section>
          )}
          <section className="grid gap-2">
            <RadioGroup
              name="level"
              required
              label={fill(text.allow, fa, { name })}
              hint={agent.locked ? text.locked : undefined}
              defaultValue={agent.level}
              options={LEVELS.map((level) => ({
                value: level,
                label: text.levels[level],
                disabled: level === 'alone' && agent.locked,
              }))}
              onChange={(level) => {
                shop.allow(id, level as Level);
                toast({ text: fill(text.allowed, fa, { name }) });
              }}
            />
          </section>
          {state === 'empty' ? (
            <EmptyState title={text.empty} text={text.emptyText} />
          ) : (
            <Chart
              conclusion={fill(text.record, fa, {
                done: week.reduce((sum, count) => sum + count, 0),
                yours: yoursOf(agent),
              })}
              measure={text.measure}
              how={text.how}
              points={week.map((count, index) => ({
                label:
                  index === week.length - 1
                    ? business.report.today
                    : weekdayName(addDays(TODAY, index + 1 - week.length), 'fa'),
                value: BigInt(count),
                shown: fill(text.unit, fa, { count }),
                short: formatNumber(count, 'fa'),
              }))}
            />
          )}
          <p>
            <TextLink href={to('agents')} className="inline-flex min-h-control items-center">
              {text.back}
            </TextLink>
          </p>
        </div>
      </div>
    </Page>
  );
}
