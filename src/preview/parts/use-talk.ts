'use client';

import { useState } from 'react';
import { useT } from '@/lib/i18n/client';
import { shop, words } from '@/messages/preview';
import type { Talk } from '../data';
import { useShop } from '../use-shop';
import { useWork } from '../work';
import { fill } from './text';

/** One conversation, the draft of the agent in it, and everything the owner can do with both. */
export function useTalk(talk: Talk) {
  const t = useT();
  const work = useWork();
  const { offline, turnOf, isMine } = useShop();
  const [problem, setProblem] = useState<string>();

  const { id, kind } = talk;
  const mine = isMine(talk);
  const reply = work.replies[id];
  const written = work.drafts[id];
  const suggestion = talk.draft && !mine ? fill(talk.draft, t) : undefined;
  // An empty text is a draft that was put aside.
  const discarded = suggestion !== undefined && written === '';
  const value = written ?? suggestion ?? '';
  const about = shop.talks[kind];

  return {
    talk,
    about,
    turn: turnOf(talk),
    mine,
    reply,
    value,
    /** The text in the composer comes from the agent, perhaps with changes. */
    isDraft: suggestion !== undefined && !discarded,
    edited: suggestion !== undefined && !discarded && value !== suggestion,
    discarded,
    unsure: kind === 'nova' && !mine,
    why: 'why' in about ? about.why : undefined,
    problem,
    write(text: string) {
      setProblem(undefined);
      // Clearing the field by hand is not the same as putting the draft aside.
      work.draft(id, text === '' && suggestion !== undefined ? ' ' : text);
    },
    send() {
      const found = offline ? words.problems.kept : value.trim() ? undefined : words.talks.empty;
      setProblem(found);
      if (found) return;
      work.focusNext(`reply ${id}`);
      work.reply(id, value.trim());
    },
    undoSend() {
      work.focusNext(`write ${id}`);
      work.takeReplyBack(id, reply!.text);
    },
    discard() {
      work.focusNext(`write ${id}`);
      work.draft(id, '');
    },
    restore() {
      work.focusNext(`write ${id}`);
      work.draft(id, undefined);
    },
    answerMyself(yes: boolean) {
      setProblem(undefined);
      if (yes) work.focusNext(`write ${id}`);
      work.draft(id, undefined);
      work.answerMyself(id, yes);
    },
  };
}
export type TalkCard = ReturnType<typeof useTalk>;
