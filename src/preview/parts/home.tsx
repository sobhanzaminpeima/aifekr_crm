'use client';

import NextLink from 'next/link';
import type { ReactNode } from 'react';
import { cx } from '@/components/ui/cx';
import { DateText } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';
import { shop, words } from '@/messages/preview';
import { agents, NOW, numbers, ZONE } from '../data';
import { useShop } from '../use-shop';
import { useView } from '../view-context';
import { useWork } from '../work';
import { Rich } from './text';

const text = words.home;
/** This morning, whatever has been answered since then. */
const HANDED_OVER = 3;

export const Today = () => {
  const t = useT();
  return <DateText value={NOW} zone={ZONE} t={t} style="long" />;
};

/** Three sentences. The numbers lead to the work they are about. */
export function Report({ className }: { className?: string }) {
  const t = useT();
  const { to } = useView();
  const { waitingTalks, waitingSlips } = useShop();
  const link = (href: string, words: string, count: number) => (
    <NextLink
      href={href}
      className="font-medium text-accent underline decoration-1 underline-offset-8"
    >
      <Rich text={words} values={{ count }} t={t} />
    </NextLink>
  );
  const talks = waitingTalks.length;
  const slips = waitingSlips.length;
  const angry = waitingTalks.some(({ id }) => id === 'maryam');
  const late = waitingSlips.some(({ id }) => id === 'debt');
  return (
    <p className={className}>
      <Rich text={text.yesterday} values={{ orders: numbers.orders }} t={t} />{' '}
      {talks === 0 ? (
        text.talksNone
      ) : (
        <Rich
          text={angry ? text.talks : text.talksRest}
          values={{ link: link(to('messages'), text.talksLink, talks) }}
          t={t}
        />
      )}{' '}
      {slips === 0 ? (
        text.slipsNone
      ) : (
        <Rich
          text={late ? text.slips : text.slipsRest}
          values={{ days: numbers.lateDays, link: link(to('approval'), text.slipsLink, slips) }}
          t={t}
        />
      )}
    </p>
  );
}

export function Tasks({ className }: { className?: string }) {
  const work = useWork();
  const { tasks } = useShop();
  if (tasks.length === 0) return <p className="text-sm text-secondary">{text.noTasks}</p>;
  return (
    <ul className={className}>
      {tasks.map((id) => {
        const done = work.tasks[id] ?? false;
        return (
          <li key={id}>
            <label className="flex min-h-control items-start gap-3 py-2">
              <input
                type="checkbox"
                checked={done}
                onChange={(event) => work.finish(id, event.target.checked)}
                className="mt-1 size-5 shrink-0 accent-accent"
              />
              <span className="min-w-0 grow">
                <span className={cx('block', done && 'text-muted line-through')}>
                  {shop.tasks[id].text}
                </span>
                <span className="block text-sm text-secondary">{shop.tasks[id].time}</span>
              </span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

/** One sentence first, then a bar that shows the same. */
export function Sales() {
  const t = useT();
  return (
    <div className="grid gap-3">
      <p>
        <Rich text={text.salesText} values={{ percent: numbers.goalPercent }} t={t} />
      </p>
      <svg aria-hidden viewBox="0 0 100 4" preserveAspectRatio="none" className="h-2 w-full">
        <rect width="100" height="4" className="fill-surface-3" />
        <rect
          x={100 - numbers.goalPercent}
          width={numbers.goalPercent}
          height="4"
          className="fill-secondary"
        />
      </svg>
    </div>
  );
}

/** What an agent did this morning, in one sentence. */
export function Did({ agent }: { agent: (typeof agents)[number] }) {
  const t = useT();
  return (
    <Rich
      text={shop.agents[agent.id].did}
      values={{ count: agent.count, left: HANDED_OVER }}
      t={t}
    />
  );
}

export const SideTitle = ({ children }: { children: ReactNode }) => (
  <h2 className="text-md">{children}</h2>
);
