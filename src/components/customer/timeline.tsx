'use client';

import {
  CreditCard,
  ListTodo,
  MessageSquare,
  NotebookPen,
  PencilLine,
  Phone,
  ShoppingBag,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Seal, type AgentInfo } from '@/components/agents/seal';
import { Button, TextLink } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAct, type Answer } from '@/components/ui/use-act';
import { mixed } from '@/components/ui/values';
import { WithState, type LoadState } from '@/components/ui/with-state';
import { useT } from '@/lib/i18n/client';
import { dayIn, formatTime, type Day } from '@/lib/time';
import { DayName } from './day-name';

const icons = {
  message: MessageSquare,
  order: ShoppingBag,
  payment: CreditCard,
  call: Phone,
  note: NotebookPen,
  task: ListTodo,
  change: PencilLine,
} satisfies Record<string, LucideIcon>;

export type TimelineEntry = {
  id: string;
  kind: keyof typeof icons;
  at: Date;
  /** One sentence: what happened. */
  title: ReactNode;
  text?: ReactNode;
  /** An agent, or the name of a person. */
  by?: AgentInfo | string;
  /** The page with the details. */
  link?: { href: string; label: string };
  /** Only for what can be taken back, such as a field that an agent has filled in. */
  onUndo?: () => Answer;
};

type TimelineProps = {
  /** The newest first. */
  entries: readonly TimelineEntry[];
  zone: string;
  now: Date;
  state?: LoadState;
  /** The first step while there is no history. */
  emptyAction?: ReactNode;
  /** Set when there are older entries. */
  onMore?: () => Answer;
};

/** Everything that happened with one customer, in one line of time, grouped by day. */
export function Timeline({ entries, zone, now, state, emptyAction, onMore }: TimelineProps) {
  const t = useT();
  const more = useAct();
  const days: { day: Day; entries: TimelineEntry[] }[] = [];
  for (const entry of entries) {
    const day = dayIn(entry.at, zone);
    if (days.at(-1)?.day !== day) days.push({ day, entries: [] });
    days.at(-1)!.entries.push(entry);
  }
  return (
    <WithState
      t={t}
      state={state}
      loading={[1, 2, 3].map((row) => (
        <div key={row} className="flex gap-3 py-2">
          <Skeleton className="size-9 shrink-0 rounded-md" />
          <div className="grid grow gap-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-1/3" />
          </div>
        </div>
      ))}
      empty={
        entries.length === 0 && {
          title: t('ui.timeline.noneTitle'),
          text: t('ui.timeline.noneText'),
          action: emptyAction,
        }
      }
    >
      <section aria-label={t('ui.timeline.label')} className="grid gap-6">
        {days.map(({ day, entries: ofDay }) => (
          <section key={day} className="grid gap-3">
            <h3 className="text-sm font-medium text-secondary">
              <DayName day={day} today={dayIn(now, zone)} />
            </h3>
            <ol>
              {ofDay.map((entry) => (
                <Entry key={entry.id} entry={entry} zone={zone} />
              ))}
            </ol>
          </section>
        ))}
        {onMore && (
          <div>
            <Button busy={more.busy} onClick={() => more.act(onMore)}>
              {t('ui.timeline.more')}
            </Button>
            <p role="alert" className="pt-2 text-sm text-danger empty:hidden">
              {more.problem}
            </p>
          </div>
        )}
      </section>
    </WithState>
  );
}

function Entry({ entry, zone }: { entry: TimelineEntry; zone: string }) {
  const t = useT();
  const { act, busy, problem } = useAct();
  const { kind, at, title, text, by, link, onUndo } = entry;
  const Icon = icons[kind];
  return (
    <li className="group relative flex gap-3 pb-5 last:pb-0">
      {/* The line of time, behind the icons. */}
      <span
        aria-hidden
        className="absolute start-4.5 top-9 bottom-0 border-s border-border group-last:hidden"
      />
      <span className="grid size-9 shrink-0 place-items-center rounded-md bg-surface-2 text-secondary">
        <Icon aria-hidden className="size-4.5" />
        <span className="sr-only">{t(`ui.timeline.kinds.${kind}`)}</span>
      </span>
      <div className="grid min-w-0 grow gap-1 pt-1">
        <p className="font-medium">{mixed(title)}</p>
        {text && <div className="text-sm text-secondary">{mixed(text)}</div>}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-secondary">
          <time dateTime={at.toISOString()}>
            <bdi>{formatTime(at, t.locale, zone)}</bdi>
          </time>
          {by && (
            <>
              <span aria-hidden>·</span>
              {typeof by === 'object' && <Seal agent={by.seal} size="xs" />}
              <span>{typeof by === 'object' ? by.name : by}</span>
            </>
          )}
          {link && (
            <TextLink href={link.href} className="inline-flex min-h-6 items-center px-1">
              {link.label}
            </TextLink>
          )}
          {onUndo && (
            <Button variant="quiet" busy={busy} onClick={() => act(onUndo)}>
              <Undo2 aria-hidden />
              {t('ui.undo')}
            </Button>
          )}
        </div>
        <p role="alert" className="text-sm text-danger empty:hidden">
          {problem}
        </p>
      </div>
    </li>
  );
}
