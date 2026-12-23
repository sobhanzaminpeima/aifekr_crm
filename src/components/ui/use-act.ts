'use client';

import { unstable_rethrow } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useT } from '@/lib/i18n/client';

/** What an action of a component answers: nothing when it worked, or a text that says what to do. */
export type Answer = Promise<string | void>;

/** Runs one action at a time, and keeps the problem that it answers, until the next one. */
export function useAct() {
  const t = useT();
  const [busy, start] = useTransition();
  const [problem, setProblem] = useState<string>();

  function act(work: () => Answer, done?: () => void) {
    if (busy) return;
    setProblem(undefined);
    start(async () => {
      let answer: string | void;
      try {
        answer = await work();
      } catch (error) {
        unstable_rethrow(error); // a redirect of a server action is not a problem
        answer = t('ui.form.failed');
      }
      start(() => {
        setProblem(answer ?? undefined);
        if (!answer) done?.();
      });
    });
  }
  return { act, busy, problem, setProblem };
}
