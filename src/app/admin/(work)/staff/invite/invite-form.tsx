'use client';

import { useState, type ReactNode } from 'react';
import { Form } from '@/components/ui/form';
import { inviteColleague } from '../actions';
import { LinkSheet, type LinkTexts } from '../link-sheet';

type InviteFormProps = {
  /** The way back from the proof brings the filled form back too. */
  draft: string;
  texts: LinkTexts;
  children: ReactNode;
};

export function InviteForm({ draft, texts, children }: InviteFormProps) {
  const [link, setLink] = useState<string>();
  if (link) return <LinkSheet link={link} texts={texts} />;
  return (
    <Form
      draft={draft}
      action={async (data) => {
        const { link: made, ...answer } = await inviteColleague(data);
        if (made) setLink(made);
        return answer;
      }}
    >
      {children}
    </Form>
  );
}
