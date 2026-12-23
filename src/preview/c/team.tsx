'use client';

import NextLink from 'next/link';
import { cx } from '@/components/ui/cx';
import { shop, words } from '@/messages/preview';
import { agents, type AgentId } from '../data';
import { Seal } from '@/components/agents/seal';
import { WaitingCount, WaitingText } from '@/components/agents/waiting';
import { useShop } from '../use-shop';
import { useView } from '../view-context';

/** What each colleague needs from the owner. Who needs something comes first. */
export function useTeam() {
  const { to } = useView();
  const { slips, waitingSlips, waitingTalks } = useShop();
  const team = agents.map((agent) => {
    const slip = slips.find((one) => one.agent === agent.id);
    const talks = agent.id === 'responder' ? waitingTalks.length : 0;
    return {
      ...agent,
      needs: talks + waitingSlips.filter((one) => one.agent === agent.id).length,
      href: to('approval', { slip: slip?.id ?? agent.id }),
    };
  });
  return team.sort((one, other) => Number(other.needs > 0) - Number(one.needs > 0));
}

export function TeamMenu() {
  const { screen, slip: wanted } = useView();
  const { slips } = useShop();
  const current = slips.find(({ id }) => id === wanted)?.agent ?? wanted;
  return (
    <ul className="grid gap-1">
      {useTeam().map(({ id, needs, href }) => (
        <li key={id}>
          <NextLink
            href={href}
            aria-current={screen === 'approval' && id === current ? 'true' : undefined}
            className="flex min-h-control items-center gap-3 rounded-md px-3 py-1 text-sm hover:bg-surface-2 aria-[current]:bg-surface-2 aria-[current]:font-medium"
          >
            <Seal agent={id} size="sm" />
            <span className="grow">{shop.agents[id].name}</span>
            <WaitingCount count={needs} />
          </NextLink>
        </li>
      ))}
    </ul>
  );
}

/** The faces of the team, large enough for a thumb. */
export function TeamStrip({ current, className }: { current?: AgentId; className?: string }) {
  return (
    <ul className={cx('grid grid-cols-6 gap-1 @4xl:gap-2', className)}>
      {useTeam().map(({ id, needs, href }) => (
        <li key={id}>
          <NextLink
            href={href}
            aria-current={id === current ? 'true' : undefined}
            className="grid h-full content-start justify-items-center gap-1.5 rounded-lg py-2 text-center text-xs @4xl:text-sm hover:bg-surface-2 aria-[current]:bg-surface-1 aria-[current]:font-medium aria-[current]:outline aria-[current]:outline-border"
          >
            <span className="relative">
              <Seal agent={id} />
              <WaitingCount count={needs} className="absolute -end-2 -top-1.5" />
            </span>
            {shop.agents[id].name}
          </NextLink>
        </li>
      ))}
    </ul>
  );
}

/** One line: does this colleague need the owner? */
export const Need = ({ needs }: { needs: number }) =>
  needs > 0 ? (
    <WaitingText>{words.team.needs}</WaitingText>
  ) : (
    <span className="text-secondary">{words.team.noNeed}</span>
  );
