'use client';

import { unstable_rethrow } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useAct } from '@/components/ui/use-act';
import { useT } from '@/lib/i18n/client';
import { accept, decline } from './actions';

type Invitation = {
  id: string;
  business: string;
  lines: string[];
  acceptOf: string;
  declineOf: string;
  declineTitle: string;
};
type InvitationListProps = {
  invitations: Invitation[];
  accept: string;
  decline: string;
  declineText: string;
  declineConfirm: string;
};

export function InvitationList({ invitations, ...texts }: InvitationListProps) {
  const t = useT();
  const { act, busy, problem } = useAct();
  const [chosen, setChosen] = useState<string>();

  async function refuse(id: string): Promise<string | void> {
    try {
      return await decline(id);
    } catch (error) {
      unstable_rethrow(error); // a redirect of the action is not a problem
      return t('ui.form.failed');
    }
  }

  return (
    <div className="grid gap-5">
      <div role="alert" className="empty:hidden">
        {problem && (
          <p className="rounded-md bg-danger-soft px-4 py-3 text-sm text-danger">{problem}</p>
        )}
      </div>
      <ul className="divide-y divide-border border-y border-border">
        {invitations.map(({ id, business, lines, acceptOf, declineOf, declineTitle }) => (
          <li key={id} className="grid gap-3 py-4">
            <div className="min-w-0 wrap-anywhere">
              <h2 className="text-md font-medium">
                <bdi>{business}</bdi>
              </h2>
              {lines.map((line) => (
                <p key={line} className="text-sm text-secondary">
                  {line}
                </p>
              ))}
            </div>
            <div className="flex flex-wrap gap-3">
              <Button
                variant="primary"
                aria-label={acceptOf}
                aria-disabled={busy || undefined}
                busy={busy && chosen === id}
                onClick={() => {
                  if (busy) return;
                  setChosen(id);
                  act(() => accept(id));
                }}
              >
                {texts.accept}
              </Button>
              <ConfirmDialog
                trigger={<Button aria-label={declineOf}>{texts.decline}</Button>}
                title={declineTitle}
                text={texts.declineText}
                confirmLabel={texts.declineConfirm}
                onConfirm={() => refuse(id)}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
