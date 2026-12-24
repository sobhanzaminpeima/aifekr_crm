'use client';

import { AlertDialog } from '@base-ui/react/alert-dialog';
import { useState, useTransition, type ReactElement, type ReactNode } from 'react';
import { useT } from '@/lib/i18n/client';
import { isTypedRight } from '@/lib/text/typed';
import { Button } from './button';
import { backdropClass, dialogClass } from './overlay';
import { TextField } from './text-field';

type TypedConfirmDialogProps = {
  trigger: ReactElement;
  /** Names the thing and, for many, how many: ۱۲ کسب‌وکار معلق شود؟ */
  title: string;
  /** What happens, and whether it can be undone. */
  text: string;
  /** What must be typed: the name of the thing, or the number of the affected ones. */
  expected: string;
  /** The verb and the thing. Never "OK". */
  confirmLabel: string;
  /** For example a sample of what is affected. */
  children?: ReactNode;
  /**
   * Gets what was typed. The server compares it again with isTypedRight(). Returns a text when it did
   * not work; the dialog then stays open and shows it.
   */
  onConfirm: (typed: string) => Promise<string | void>;
};

/** For what cannot be taken back or concerns many: nobody confirms it with one tap by mistake. */
export function TypedConfirmDialog(props: TypedConfirmDialogProps) {
  const { trigger, title, text, expected, confirmLabel, children, onConfirm } = props;
  const t = useT();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [problem, setProblem] = useState<string>();
  const [busy, start] = useTransition();

  function change(next: boolean) {
    if (busy) return;
    setTyped('');
    setProblem(undefined);
    setOpen(next);
  }

  function confirm() {
    if (busy) return;
    if (!isTypedRight(typed, expected)) {
      setProblem(t('ui.typedConfirm.wrong', { expected }));
      return;
    }
    start(async () => {
      const answer = await onConfirm(typed);
      start(() => {
        setProblem(answer ?? undefined);
        if (answer) return;
        setTyped('');
        setOpen(false);
      });
    });
  }

  return (
    <AlertDialog.Root open={open} onOpenChange={change}>
      <AlertDialog.Trigger render={trigger} />
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={backdropClass} />
        <AlertDialog.Popup className={`${dialogClass} gap-3 p-5`}>
          <AlertDialog.Title className="text-lg">{title}</AlertDialog.Title>
          <AlertDialog.Description className="text-sm text-secondary">
            {text}
          </AlertDialog.Description>
          {children}
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              confirm();
            }}
          >
            <TextField
              name="typed"
              label={t('ui.typedConfirm.label', { expected })}
              value={typed}
              autoComplete="off"
              onChange={(event) => setTyped(event.target.value)}
            />
            <p role="alert" className="text-sm text-danger empty:hidden">
              {problem}
            </p>
            <div className="flex flex-wrap gap-3">
              <Button type="submit" variant="danger" busy={busy}>
                {confirmLabel}
              </Button>
              <AlertDialog.Close render={<Button>{t('ui.cancel')}</Button>} />
            </div>
          </form>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
