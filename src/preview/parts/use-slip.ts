'use client';

import { useState } from 'react';
import { useT } from '@/lib/i18n/client';
import { toLatinDigits } from '@/lib/text/digits';
import { shop, words } from '@/messages/preview';
import type { Slip } from '../data';
import { piecesOf, useShop } from '../use-shop';
import { useWork } from '../work';
import { fill } from './text';

/** One suggestion of an agent and everything the owner can do with it. The look is up to the page. */
export function useSlip(slip: Slip) {
  const t = useT();
  const work = useWork();
  const { offline } = useShop();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<string>();

  const text = shop.slips[slip.kind];
  const edit = work.edits[slip.id];
  const count = piecesOf(edit);
  const original = 'message' in text ? fill(text.message, t) : undefined;

  function check(): string | undefined {
    if (offline) return words.problems.kept;
    if (edit === undefined) return undefined;
    if (original !== undefined) return edit.trim() ? undefined : words.slip.textProblem;
    return /^[1-9]\d{0,2}$/.test(toLatinDigits(edit).trim()) ? undefined : words.slip.countProblem;
  }
  function decide(answer: 'yes' | 'no') {
    // A purchase stays a draft, and a "no" sends nothing: both can always be taken back.
    const always = answer === 'no' || original === undefined;
    work.focusNext(`result ${slip.id}`);
    work.decide(slip.id, answer, always ? 'always' : slip.risky ? 'never' : 'seconds');
    setEditing(false);
    setConfirming(false);
  }

  return {
    slip,
    text,
    count,
    original,
    ask: fill(text.ask, t, { count }),
    message: edit ?? original,
    edit,
    changed: edit !== undefined && edit !== original,
    decision: work.decisions[slip.id],
    editing,
    confirming,
    problem,
    approve() {
      const found = check();
      setProblem(found);
      if (found) return;
      if (slip.risky && !confirming) setConfirming(true);
      else decide('yes');
    },
    reject() {
      setProblem(offline ? words.problems.kept : undefined);
      if (!offline) decide('no');
    },
    stopConfirming: () => setConfirming(false),
    startEdit() {
      work.focusNext(`edit ${slip.id}`);
      setEditing(true);
    },
    change(value: string) {
      setProblem(undefined);
      work.edit(slip.id, value);
    },
    restore() {
      setProblem(undefined);
      work.edit(slip.id, undefined);
      setEditing(false);
      work.focusNext(`ask ${slip.id}`);
    },
    undo() {
      work.focusNext(`ask ${slip.id}`);
      work.takeBack(slip.id);
    },
  };
}
export type SlipCard = ReturnType<typeof useSlip>;
