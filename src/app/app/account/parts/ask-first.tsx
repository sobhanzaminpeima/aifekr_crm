'use client';

import { unstable_rethrow } from 'next/navigation';
import { Button, type ButtonVariant } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import type { FormResult } from '@/components/ui/form';
import { useToast } from '@/components/ui/toast';
import { useT } from '@/lib/i18n/client';

type AskFirstProps = {
  /** The button, and its full name when several look the same. */
  label: string;
  fullLabel?: string;
  title: string;
  text: string;
  done: string;
  variant?: ButtonVariant;
  action: () => Promise<FormResult>;
};

/** A button that asks before it changes something that is hard to undo. */
export function AskFirst(props: AskFirstProps) {
  const { label, fullLabel, title, text, done, variant = 'quiet', action } = props;
  const t = useT();
  const toast = useToast();
  async function confirm() {
    try {
      const { message } = await action();
      if (message) return message;
    } catch (error) {
      unstable_rethrow(error); // the redirect to the proof
      return t('ui.form.failed');
    }
    toast({ text: done });
  }
  return (
    <ConfirmDialog
      trigger={
        <Button variant={variant} aria-label={fullLabel}>
          {label}
        </Button>
      }
      title={title}
      text={text}
      confirmLabel={label}
      onConfirm={confirm}
    />
  );
}
