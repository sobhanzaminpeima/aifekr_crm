'use client';

import NextLink from 'next/link';
import type { ReactNode } from 'react';
import { WaitingDot } from '@/components/agents/waiting';
import { Skeleton } from '@/components/ui/skeleton';
import { MixedText } from '@/components/ui/values';
import { WithState, type LoadState } from '@/components/ui/with-state';
import { useT } from '@/lib/i18n/client';

export type TalkItem = {
  id: string;
  name: string;
  href: string;
  /** The last words of the conversation. */
  last: string;
  when: ReactNode;
  /** One short word beside the name, such as «ناراضی». */
  mark?: ReactNode;
  /** This person has to answer. */
  waits?: boolean;
};

type TalkListProps = {
  talks: readonly TalkItem[];
  /** The conversation that is open. */
  current?: string;
  state?: LoadState;
};

/** All conversations as in a messenger: two lines for each, as close as a finger allows. */
export function TalkList({ talks, current, state }: TalkListProps) {
  const t = useT();
  return (
    <WithState
      t={t}
      state={state}
      loading={[1, 2, 3, 4].map((row) => (
        <div key={row} className="flex items-center gap-3 px-3 py-2">
          <Skeleton className="size-10 shrink-0 rounded-lg" />
          <div className="grid grow gap-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-4 w-4/5" />
          </div>
        </div>
      ))}
      empty={talks.length === 0 && { title: t('ui.talk.noneTitle'), text: t('ui.talk.noneText') }}
    >
      <nav aria-label={t('ui.talk.all')}>
        <ul>
          {talks.map(({ id, name, href, last, when, mark, waits }) => (
            <li key={id}>
              <NextLink
                href={href}
                aria-current={id === current ? 'true' : undefined}
                className="flex min-h-16 items-center gap-3 border-b border-border px-3 py-2 -outline-offset-2 hover:bg-surface-2 aria-[current]:bg-surface-2"
              >
                <span
                  aria-hidden
                  className="grid size-10 shrink-0 place-items-center rounded-lg bg-surface-3 font-medium text-secondary"
                >
                  {[...name][0]}
                </span>
                <span className="min-w-0 grow">
                  <span className="flex items-center gap-2">
                    <strong className="min-w-0 truncate text-sm font-medium">{name}</strong>
                    {mark && <span className="shrink-0">{mark}</span>}
                    <span className="ms-auto shrink-0 text-xs text-secondary">{when}</span>
                  </span>
                  <span className="flex items-center gap-2 text-sm text-secondary">
                    <span className="grow truncate">
                      <MixedText>{last}</MixedText>
                    </span>
                    {waits && (
                      <>
                        <WaitingDot />
                        <span className="sr-only">{t('ui.talk.waits')}</span>
                      </>
                    )}
                  </span>
                </span>
              </NextLink>
            </li>
          ))}
        </ul>
      </nav>
    </WithState>
  );
}
