'use client';

import { LayoutGrid } from 'lucide-react';
import NextLink from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import type { ComponentType } from 'react';
import { cx } from '@/components/ui/cx';
import type { LoadState } from '@/components/ui/with-state';
import { groups as text } from '@/messages/preview';
import { ThemeButton } from '../theme';
import { isOneOf } from '../view';
import { CommandGroup } from './command';
import { CustomerGroup } from './customer';
import { DecisionsGroup } from './decisions';
import { ListsGroup } from './lists';
import { GROUPS, GROUP_STATES, groupHref, type Group, type GroupState } from './names';
import { OrderGroup } from './order';
import { ReportGroup } from './report';
import { StagesGroup } from './stages';
import { TalkGroup } from './talk';

export type GroupProps = { state: GroupState; load: LoadState };
const pages: Record<Group, ComponentType<GroupProps>> = {
  decisions: DecisionsGroup,
  talk: TalkGroup,
  customer: CustomerGroup,
  stages: StagesGroup,
  order: OrderGroup,
  lists: ListsGroup,
  command: CommandGroup,
  report: ReportGroup,
};
const place = 'grid min-h-control min-w-control place-items-center rounded-sm';
const select =
  'h-9 min-w-0 flex-1 rounded-sm border border-field-border bg-surface-1 px-2 text-sm sm:max-w-52';

/** One group of shared parts, with a switch for its state. */
export function GroupPage({ group }: { group: Group }) {
  const router = useRouter();
  const wanted = useSearchParams().get('state');
  const state = isOneOf(GROUP_STATES, wanted) ? wanted : 'normal';
  const Page = pages[group];
  const load: LoadState =
    state === 'loading' || state === 'forbidden'
      ? state
      : state === 'error'
        ? { problem: text.problem, onRetry: () => router.replace(groupHref(group)) }
        : 'ready';
  return (
    <div className="min-h-dvh bg-surface-1">
      <nav
        aria-label={text.title}
        className="flex items-center gap-2 border-b border-field-border bg-surface-3 px-2 text-sm"
      >
        <NextLink href="/preview/parts" aria-label={text.back} title={text.back} className={place}>
          <LayoutGrid aria-hidden className="size-5" />
        </NextLink>
        <select
          aria-label={text.parts}
          value={group}
          onChange={(event) => router.push(groupHref(event.target.value as Group, state))}
          className={select}
        >
          {GROUPS.map((one) => (
            <option key={one} value={one}>
              {text.names[one]}
            </option>
          ))}
        </select>
        <select
          aria-label={text.state}
          value={state}
          onChange={(event) => router.replace(groupHref(group, event.target.value as GroupState))}
          className={select}
        >
          {GROUP_STATES.map((one) => (
            <option key={one} value={one}>
              {text.states[one]}
            </option>
          ))}
        </select>
        <ThemeButton className={place} />
      </nav>
      <main
        id="content"
        className={cx(
          'mx-auto grid gap-8 px-4 pt-6 pb-16 lg:pt-10',
          // A board uses the whole width, as in the wide frame.
          group === 'stages' ? 'lg:px-6' : 'max-w-6xl lg:px-10',
        )}
      >
        <h1 className="sr-only">{text.names[group]}</h1>
        <Page key={state} state={state} load={load} />
      </main>
    </div>
  );
}

/** The list of all groups and frames. */
export function GroupIndex() {
  const link =
    'flex min-h-control items-center border-b border-border py-2 font-medium hover:text-accent';
  return (
    <main className="mx-auto grid max-w-3xl gap-8 px-5 pt-8 pb-16">
      <header className="flex items-start justify-between gap-4">
        <div className="grid gap-2">
          <h1 className="text-xl lg:text-2xl">{text.title}</h1>
          <p className="text-secondary">{text.text}</p>
        </div>
        <ThemeButton className={`${place} shrink-0 border border-field-border`} />
      </header>
      <div className="grid gap-8 sm:grid-cols-2">
        <section>
          <h2 className="text-lg">{text.parts}</h2>
          <ul>
            {GROUPS.map((group) => (
              <li key={group}>
                <NextLink href={groupHref(group)} className={link}>
                  {text.names[group]}
                </NextLink>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h2 className="text-lg">{text.framesTitle}</h2>
          <ul>
            {(Object.keys(text.frames) as (keyof typeof text.frames)[]).map((frame) => (
              <li key={frame}>
                <NextLink href={`/preview/frames/${frame}`} className={link}>
                  {text.frames[frame]}
                </NextLink>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <p>
        <NextLink href="/preview" className="font-medium text-accent underline">
          {text.directions}
        </NextLink>
      </p>
    </main>
  );
}
