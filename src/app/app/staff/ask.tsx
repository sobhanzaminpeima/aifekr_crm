'use client';

import { unstable_rethrow } from 'next/navigation';
import type { ComponentProps } from 'react';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useToast } from '@/components/ui/toast';
import { useT } from '@/lib/i18n/client';

type AskProps = Omit<ComponentProps<typeof ConfirmDialog>, 'onConfirm'> & {
  work: () => Promise<string | void>;
  /** Shown when it worked. */
  done: string;
  onDone?: () => void;
};

/** <ConfirmDialog> for a server action: a broken line becomes a text, and success a message. */
export function Ask({ work, done, onDone, ...dialog }: AskProps) {
  const t = useT();
  const toast = useToast();
  return (
    <ConfirmDialog
      {...dialog}
      onConfirm={async () => {
        try {
          const problem = await work();
          if (problem) return problem;
        } catch (error) {
          unstable_rethrow(error); // a redirect of the action is not a problem
          return t('ui.form.failed');
        }
        toast({ text: done });
        onDone?.();
      }}
    />
  );
}
