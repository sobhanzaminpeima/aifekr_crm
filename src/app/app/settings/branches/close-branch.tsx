'use client';

import { unstable_rethrow } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useToast } from '@/components/ui/toast';
import { useT } from '@/lib/i18n/client';
import { closeThisBranch } from './actions';

type CloseBranchProps = {
  id: string;
  texts: Record<'close' | 'closeOf' | 'title' | 'text' | 'closed', string>;
};

export function CloseBranch({ id, texts }: CloseBranchProps) {
  const t = useT();
  const toast = useToast();

  async function close() {
    try {
      const problem = await closeThisBranch(id);
      if (problem) return problem;
    } catch (error) {
      unstable_rethrow(error); // the redirect to the proof
      return t('ui.form.failed');
    }
    toast({ text: texts.closed });
  }

  return (
    <ConfirmDialog
      trigger={
        <Button variant="quiet" aria-label={texts.closeOf}>
          {texts.close}
        </Button>
      }
      title={texts.title}
      text={texts.text}
      confirmLabel={texts.close}
      onConfirm={close}
    />
  );
}
