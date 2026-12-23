'use client';

import NextLink from 'next/link';
import type { ReactNode } from 'react';
import { cx } from '@/components/ui/cx';
import { useT } from '@/lib/i18n/client';
import { shop, words } from '@/messages/preview';
import type { Talk } from '../data';
import { Mood } from '../parts/customer';
import { fill } from '../parts/text';
import { WaitingDot } from '@/components/agents/waiting';
import { useShop } from '../use-shop';
import { useView } from '../view-context';

type RowProps = {
  href: string;
  current: boolean;
  start: ReactNode;
  title: string;
  mark?: ReactNode;
  end: ReactNode;
  text: string;
  waits: boolean;
};

/** Two lines for each conversation, as close as a finger allows. */
export const Row = ({ href, current, start, title, mark, end, text, waits }: RowProps) => (
  <li>
    <NextLink
      href={href}
      aria-current={current ? 'true' : undefined}
      className="flex min-h-16 items-center gap-3 border-b border-border px-3 py-2 -outline-offset-2 hover:bg-surface-2 @4xl:aria-[current]:bg-surface-2"
    >
      {start}
      <span className="min-w-0 grow">
        <span className="flex items-baseline gap-2">
          <strong className="min-w-0 truncate text-sm font-medium">{title}</strong>
          <span className="grow">{mark}</span>
          <span className="text-xs whitespace-nowrap text-secondary">{end}</span>
        </span>
        <span className="flex items-center gap-2 text-sm text-secondary">
          <span className="grow truncate">{text}</span>
          {waits && (
            <>
              <WaitingDot />
              <span className="sr-only">{words.talks.waiting}</span>
            </>
          )}
        </span>
      </span>
    </NextLink>
  </li>
);

const Initial = ({ name }: { name: string }) => (
  <span
    aria-hidden
    className="grid size-10 shrink-0 place-items-center rounded-lg bg-surface-3 font-medium text-secondary"
  >
    {[...name][0]}
  </span>
);

export function TalkRow({ talk, current }: { talk: Talk; current: boolean }) {
  const t = useT();
  const { to } = useView();
  const { turnOf } = useShop();
  return (
    <Row
      href={to('messages', { talk: talk.id })}
      current={current}
      start={<Initial name={talk.name} />}
      title={talk.name}
      mark={<Mood talk={talk} />}
      end={shop.talks[talk.kind].time}
      text={fill(talk.lines.at(-1)!.text, t)}
      waits={turnOf(talk) === 'you'}
    />
  );
}

/** The column with the list. On a phone it is the whole page until something is opened. */
export const Column = ({ hidden, children }: { hidden: boolean; children: ReactNode }) => (
  <div
    className={cx(
      'w-full overflow-y-auto border-border bg-surface-1 @4xl:block @4xl:w-80 @4xl:shrink-0 @4xl:border-e',
      hidden && 'hidden',
    )}
  >
    {children}
  </div>
);

export const ColumnTitle = ({ level, children }: { level: 1 | 2; children: ReactNode }) => {
  const Title = level === 1 ? 'h1' : 'h2';
  return (
    <Title className="flex h-14 items-center border-b border-border px-4 text-md">{children}</Title>
  );
};
