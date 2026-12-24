'use client';

import { useState, type ReactNode } from 'react';
import { Ask } from '@/app/app/staff/ask';
import { Button } from '@/components/ui/button';
import { makeNewLink } from './actions';
import { LinkSheet, type LinkTexts } from './link-sheet';

type NewLinkProps = {
  id: string;
  /** What comes first for an owner: the yes of a second person. */
  before: ReactNode;
  mayDo: boolean;
  ask: Record<'label' | 'title' | 'text' | 'done', string>;
  texts: LinkTexts;
};

/**
 * Always at the same place of the page: a link uses up the approval, the page is drawn again, and the
 * link must stay on it.
 */
export function NewLink({ id, before, mayDo, ask, texts }: NewLinkProps) {
  const [link, setLink] = useState<string>();
  if (link) return <LinkSheet link={link} texts={texts} />;
  return (
    <div className="grid justify-items-start gap-3">
      {before}
      {mayDo && (
        <Ask
          trigger={<Button>{ask.label}</Button>}
          title={ask.title}
          text={ask.text}
          confirmLabel={ask.label}
          done={ask.done}
          work={async () => {
            const answer = await makeNewLink(id);
            if (answer.message) return answer.message;
            setLink(answer.link);
          }}
        />
      )}
    </div>
  );
}
