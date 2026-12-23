'use client';

import { useRef, useState, type ReactNode } from 'react';
import type { AgentInfo } from '@/components/agents/seal';
import { useAct, type Answer } from '@/components/ui/use-act';
import { useT } from '@/lib/i18n/client';
import type { ComposerProps } from './composer';

type Draft = { agent: AgentInfo; text: string; why?: ReactNode };
type Sent = { text: string; fromDraft: boolean; edited: boolean };

/**
 * The state of one <Composer>. What a person has typed always wins: a draft that arrives later does
 * not replace it. Give the composer a `key` with the id of the conversation.
 */
export function useComposer({ draft, onSend }: { draft?: Draft; onSend: (sent: Sent) => Answer }): {
  composer: ComposerProps;
  putBack: (text: string) => void;
} {
  const t = useT();
  const field = useRef<HTMLTextAreaElement>(null);
  const [written, setWritten] = useState<string>();
  /** The draft that is not in the field any more: put aside, or already sent. */
  const [gone, setGone] = useState<{ text: string; aside: boolean }>();
  const { act, busy, problem, setProblem } = useAct();

  const offered = draft && draft.text !== gone?.text ? draft : undefined;
  // A draft that comes while somebody is writing waits until the field is empty again.
  const [own, setOwn] = useState(false);
  const inField = offered && !own ? offered : undefined;
  const value = written ?? inField?.text ?? '';
  const edited = inField !== undefined && value !== inField.text;
  const toField = () => field.current?.focus();

  function reset(next: typeof gone) {
    setGone(next);
    setWritten(undefined);
    setOwn(false);
    setProblem(undefined);
  }
  return {
    putBack(text) {
      setProblem(undefined);
      setOwn(true);
      setWritten(text);
      toField();
    },
    composer: {
      value,
      busy,
      problem,
      field: { ref: field },
      onWrite(text) {
        setProblem(undefined);
        if (!inField) setOwn(text !== '');
        setWritten(text === '' && !inField ? undefined : text);
      },
      onSend() {
        const text = value.trim();
        if (!text) {
          setProblem(t('ui.talk.empty'));
          toField();
          return;
        }
        act(
          () => onSend({ text, fromDraft: inField !== undefined, edited }),
          () => {
            reset(inField ? { text: inField.text, aside: false } : gone);
            toField();
          },
        );
      },
      draft: inField && {
        agent: inField.agent,
        why: inField.why,
        edited,
        onDiscard() {
          reset({ text: inField.text, aside: true });
          toField();
        },
      },
      onRestore:
        gone?.aside && draft?.text === gone.text && !value
          ? () => {
              reset(undefined);
              toField();
            }
          : undefined,
    },
  };
}
