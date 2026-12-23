'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { UNDO_MS } from './undo';

/** `settled`: it has left and cannot be taken back any more. */
export type Decision = { answer: 'yes' | 'no'; settled: boolean };
export type Reply = { text: string; settled: boolean };

type Work = {
  decisions: Record<string, Decision | undefined>;
  /** What the owner has written over a suggestion: a message or a number of pieces. */
  edits: Record<string, string | undefined>;
  replies: Record<string, Reply | undefined>;
  drafts: Record<string, string | undefined>;
  /** Who answers a conversation, when the owner has changed it. */
  mine: Record<string, boolean | undefined>;
  tasks: Record<string, boolean | undefined>;
};
const nothing: Work = { decisions: {}, edits: {}, replies: {}, drafts: {}, mine: {}, tasks: {} };

function useWorkState() {
  const [work, setWork] = useState(nothing);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const running = timers.current;
    return () => running.forEach((timer) => clearTimeout(timer));
  }, []);

  /** What gets the focus next, because the pressed button is gone: the element with this data-focus. */
  const [wanted, setWanted] = useState<{ key: string }>();
  useEffect(() => {
    if (!wanted) return;
    document.querySelector<HTMLElement>(`[data-focus="${CSS.escape(wanted.key)}"]`)?.focus();
  }, [wanted]);

  function put<Part extends keyof Work>(part: Part, id: string, value: Work[Part][string]) {
    // The newest is always the last one.
    setWork((now) => {
      const rest = Object.fromEntries(Object.entries(now[part]).filter(([key]) => key !== id));
      return { ...now, [part]: { ...rest, [id]: value } };
    });
  }
  const stop = (key: string) => clearTimeout(timers.current.get(key));
  const later = (key: string, then: () => void) => {
    stop(key);
    timers.current.set(key, setTimeout(then, UNDO_MS));
  };

  return {
    ...work,
    focusNext: (key: string) => setWanted({ key }),
    /** `undo`: for some seconds, for as long as wanted, or never. */
    decide(id: string, answer: Decision['answer'], undo: 'seconds' | 'always' | 'never') {
      put('decisions', id, { answer, settled: undo === 'never' });
      if (undo === 'seconds') {
        later(`slip ${id}`, () => put('decisions', id, { answer, settled: true }));
      }
    },
    takeBack(id: string) {
      stop(`slip ${id}`);
      put('decisions', id, undefined);
    },
    edit: (id: string, text: string | undefined) => put('edits', id, text),
    reply(id: string, text: string) {
      put('replies', id, { text, settled: false });
      later(`talk ${id}`, () => put('replies', id, { text, settled: true }));
    },
    takeReplyBack(id: string, text: string) {
      stop(`talk ${id}`);
      put('replies', id, undefined);
      put('drafts', id, text);
    },
    draft: (id: string, text: string | undefined) => put('drafts', id, text),
    answerMyself: (id: string, mine: boolean) => put('mine', id, mine),
    finish: (id: string, done: boolean) => put('tasks', id, done),
  };
}

const WorkContext = createContext<ReturnType<typeof useWorkState> | null>(null);

/** What the visitor has done in the prototypes. It is shared by all directions and never saved. */
export function WorkProvider({ children }: { children: ReactNode }) {
  return <WorkContext value={useWorkState()}>{children}</WorkContext>;
}

export function useWork() {
  const work = useContext(WorkContext);
  if (!work) throw new Error('useWork() needs WorkProvider');
  return work;
}
