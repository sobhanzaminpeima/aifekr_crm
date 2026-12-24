'use client';

import { ArrowRight } from 'lucide-react';
import NextLink from 'next/link';
import { cx } from '@/components/ui/cx';
import { shop, words } from '@/messages/preview';
import { Seal } from '@/components/agents/seal';
import { Clock } from '../parts/text';
import { useChosenSlip } from '../use-chosen';
import { useShop } from '../use-shop';
import { useView } from '../view-context';
import { useWork } from '../work';
import { Chat } from './chat';
import { Column, ColumnTitle, Row } from './list';
import { SlipB } from './slip';

const text = words.slip;

/** Each question of the team is a conversation in the list. */
export function ApprovalB() {
  const { to, slip: opened } = useView();
  const { slips } = useShop();
  const { decisions } = useWork();
  const { chosen } = useChosenSlip();
  const isOpen = opened !== undefined;
  if (!chosen) return null;
  const agent = shop.agents[chosen.agent];
  const Title = isOpen ? 'h1' : 'h2';
  return (
    <div className="flex h-full">
      <Column hidden={isOpen}>
        <ColumnTitle level={isOpen ? 2 : 1}>{words.screens.approval}</ColumnTitle>
        <ul>
          {slips.map((slip) => (
            <Row
              key={slip.id}
              href={to('approval', { slip: slip.id })}
              current={slip === chosen}
              start={<Seal agent={slip.agent} />}
              title={shop.slips[slip.kind].topic}
              end={<Clock time={slip.time} />}
              text={shop.agents[slip.agent].name}
              waits={!decisions[slip.id]}
            />
          ))}
        </ul>
      </Column>
      <div className={cx('min-w-0 grow flex-col @4xl:flex', isOpen ? 'flex' : 'hidden')}>
        <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-border px-2 py-1 @4xl:px-8">
          <NextLink
            href={to('approval')}
            aria-label={text.list}
            title={text.list}
            className="grid size-control shrink-0 place-items-center text-secondary @4xl:hidden"
          >
            <ArrowRight aria-hidden className="size-5 ltr:-scale-x-100" />
          </NextLink>
          <div>
            <Title className="text-md">{agent.name}</Title>
            <p className="text-xs text-secondary">{agent.job}</p>
          </div>
        </header>
        <Chat label={text.list}>
          <SlipB key={chosen.id} slip={chosen} docked />
        </Chat>
      </div>
    </div>
  );
}
