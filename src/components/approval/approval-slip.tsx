'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { waitingEdge } from '@/components/agents/waiting';
import type { AgentInfo } from '@/components/agents/seal';
import { cx } from '@/components/ui/cx';
import { Skeleton } from '@/components/ui/skeleton';
import { TextArea, TextField } from '@/components/ui/text-field';
import { useAct, type Answer } from '@/components/ui/use-act';
import { mixed, MixedText } from '@/components/ui/values';
import { useT } from '@/lib/i18n/client';
import {
  BeforeAfter,
  SlipAgain,
  SlipAsk,
  SlipButtons,
  SlipFacts,
  SlipResult,
  SlipWho,
  SlipWhy,
  type SlipFact,
} from './slip-parts';

export type SlipContent =
  | {
      kind: 'message';
      /** The exact words. `shown` is the same with codes and amounts in the right direction. */
      text: string;
      shown?: ReactNode;
    }
  | {
      kind: 'change';
      before: SlipFact;
      /** Gets what the owner is typing, so that the result follows it. */
      after: (edited?: string) => SlipFact;
    };

export type SlipEdit = {
  label: string;
  /** What the agent suggests. */
  value: string;
  kind: 'text' | 'number';
  /** Answers what is wrong with a text, or nothing. An empty text is always refused. */
  check?: (value: string) => string | undefined;
};

export type ApprovalSlipProps = {
  agent: AgentInfo;
  when: ReactNode;
  /** A few words for the result, such as what it was about. */
  topic: string;
  ask: string;
  /** Who gets it or what it is about. */
  to?: ReactNode;
  facts?: readonly SlipFact[];
  content: SlipContent;
  edit?: SlipEdit;
  why: ReactNode;
  source?: ReactNode;
  yes: string;
  /** Risky work is asked a second time, and says that there is no way back. */
  again?: { title: string; text: ReactNode; yes: string };
  /** Set when it is decided. The slip then becomes its result. */
  decision?: { yes: boolean; text: ReactNode; changed?: boolean };
  /** False when this person may see the slip, but not decide. */
  canDecide?: boolean;
  /** The slip is the page: a larger question, and buttons that stay in sight on a phone. */
  large?: boolean;
  /** Of the question, below the title of the page or of its section. */
  level?: 2 | 3;
  /** Gets the text of the owner when it is not the one of the agent. */
  onApprove: (edited?: string) => Answer;
  onReject: () => Answer;
  onUndo?: () => Answer;
};

/**
 * One suggestion of an agent: read it, change it, say yes or no, take it back. It looks like a
 * letter: no box, one lapis line, the question as the title.
 */
export function ApprovalSlip(props: ApprovalSlipProps) {
  const { content, edit, decision, large, level = 2, again, canDecide = true } = props;
  const t = useT();
  const root = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [edited, setEdited] = useState<string>();
  const { act, busy, problem, setProblem } = useAct();
  const value = edited ?? edit?.value ?? '';
  const changed = edited !== undefined && edited !== edit?.value;

  // The pressed button is gone after an answer, so the focus goes to what took its place. Only when
  // the change came from here, not when a colleague has decided.
  const acted = useRef(false);
  const focus = (part: 'ask' | 'result' | 'edit') =>
    root.current
      ?.querySelector<HTMLElement>(part === 'edit' ? 'textarea, input' : `[data-part="${part}"]`)
      ?.focus();
  const decided = decision !== undefined;
  useEffect(() => {
    if (acted.current) focus(decided ? 'result' : 'ask');
    acted.current = false;
  }, [decided]);
  useEffect(() => {
    if (editing) focus('edit');
  }, [editing]);

  const run = (work: () => Answer) =>
    act(() => {
      acted.current = true;
      return work().then((answer) => {
        if (answer) acted.current = false;
        else {
          setEditing(false);
          setAsking(false);
        }
        return answer;
      });
    });

  function approve() {
    const wrong = changed ? (value.trim() ? edit?.check?.(value) : t('ui.slip.empty')) : undefined;
    setProblem(wrong);
    if (wrong) focus('edit');
    else if (again && !asking) setAsking(true);
    else run(() => props.onApprove(changed ? value.trim() : undefined));
  }

  let inside: ReactNode;
  if (decision) {
    const { onUndo } = props;
    inside = (
      <SlipResult
        data-part="result"
        topic={props.topic}
        {...decision}
        busy={busy}
        problem={problem}
        onUndo={onUndo && canDecide ? () => run(onUndo) : undefined}
        className="border-y border-border py-4"
      />
    );
  } else {
    const field = edit && {
      name: 'slip-edit',
      required: true,
      label: edit.label,
      value,
      onChange: (event: { target: { value: string } }) => {
        setProblem(undefined);
        setEdited(event.target.value);
      },
      className: 'lg:text-md',
    };
    inside = (
      <article className={cx('grid gap-4 ps-4 @4xl:gap-5 @4xl:ps-8', waitingEdge)}>
        <div className="grid gap-2 @4xl:gap-3">
          <SlipWho agent={props.agent} when={props.when} />
          <SlipAsk
            data-part="ask"
            level={level}
            className={large ? 'text-xl @4xl:text-2xl' : 'text-lg @4xl:text-xl'}
          >
            <MixedText>{props.ask}</MixedText>
          </SlipAsk>
        </div>
        {props.facts && (
          <SlipFacts facts={props.facts} note={again ? t('ui.slip.noUndo') : undefined} />
        )}
        <div className="grid gap-2">
          {props.to && <p className="text-sm text-secondary">{mixed(props.to)}</p>}
          {content.kind === 'change' && (
            <BeforeAfter
              before={content.before}
              after={content.after(changed ? value : undefined)}
            />
          )}
          {content.kind === 'message' && !editing && (
            <p className="text-md leading-body whitespace-pre-line">
              {mixed(changed ? value : (content.shown ?? content.text))}
            </p>
          )}
          {editing && field && edit?.kind === 'text' && <TextArea {...field} rows={5} />}
          {editing && field && edit?.kind === 'number' && <TextField {...field} kind="number" />}
        </div>
        <SlipWhy why={props.why} source={props.source} />
        {!canDecide && (
          <p className="border-t border-border pt-3 text-sm text-secondary">
            {t('ui.slip.notYours')}
          </p>
        )}
        {canDecide && again && asking && (
          <SlipAgain
            {...again}
            busy={busy}
            problem={problem}
            onYes={approve}
            onNo={() => {
              setProblem(undefined);
              setAsking(false);
            }}
          />
        )}
        {canDecide && !asking && (
          <SlipButtons
            yes={props.yes}
            problem={problem}
            busy={busy}
            docked={large}
            onApprove={approve}
            onReject={() => run(props.onReject)}
            onEdit={edit && (() => setEditing(true))}
            restore={
              editing
                ? {
                    label: t('ui.slip.restore'),
                    onSelect: () => {
                      setProblem(undefined);
                      setEdited(undefined);
                      setEditing(false);
                      focus('ask');
                    },
                  }
                : undefined
            }
          />
        )}
      </article>
    );
  }
  return (
    <div ref={root} className="@container">
      {inside}
    </div>
  );
}

/** The shape of a slip that is still coming. Put it in <LoadingState>. */
export const SlipSkeleton = () => (
  <div className="grid gap-5 border-s-4 border-s-border ps-5">
    <Skeleton className="h-7 w-40" />
    <Skeleton className="h-8 w-4/5" />
    <Skeleton className="h-24 w-full" />
    <Skeleton className="h-control w-56" />
  </div>
);
