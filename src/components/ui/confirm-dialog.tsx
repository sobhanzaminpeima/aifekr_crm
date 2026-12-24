'use client';

import { AlertDialog } from '@base-ui/react/alert-dialog';
import { useRef, useState, useTransition, type ReactElement } from 'react';
import { useT } from '@/lib/i18n/client';
import { Button } from './button';
import { backdropClass, dialogClass } from './overlay';

type ConfirmDialogProps = {
  /** Without it, the page opens the question with `open`, for example from a menu. */
  trigger?: ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Names the thing: «سفارش ۱۲۰۴» حذف شود؟ */
  title: string;
  /** What happens, and whether it can be undone. */
  text: string;
  /** The verb and the thing: حذف سفارش. Never "OK". */
  confirmLabel: string;
  /** Returns a text when it did not work; the dialog then stays open and shows it. */
  onConfirm: () => Promise<string | void>;
};

/** Asks before something that is lost or hard to undo. The focus starts on the harmless answer. */
export function ConfirmDialog(props: ConfirmDialogProps) {
  const t = useT();
  const cancel = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const open = props.open ?? isOpen;
  const setOpen = (next: boolean) => {
    setIsOpen(next);
    props.onOpenChange?.(next);
  };
  const [problem, setProblem] = useState<string>();
  const [busy, start] = useTransition();

  function confirm() {
    if (busy) return;
    start(async () => {
      const answer = await props.onConfirm();
      start(() => {
        setProblem(answer ?? undefined);
        if (!answer) setOpen(false);
      });
    });
  }

  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setProblem(undefined);
        setOpen(next);
      }}
    >
      {props.trigger && <AlertDialog.Trigger render={props.trigger} />}
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className={backdropClass} />
        <AlertDialog.Popup initialFocus={cancel} className={`${dialogClass} gap-3 p-5`}>
          <AlertDialog.Title className="text-lg">{props.title}</AlertDialog.Title>
          <AlertDialog.Description className="text-sm text-secondary">
            {props.text}
          </AlertDialog.Description>
          <p role="alert" className="text-sm text-danger empty:hidden">
            {problem}
          </p>
          <div className="mt-2 flex flex-wrap gap-3">
            <Button variant="danger" busy={busy} onClick={confirm}>
              {props.confirmLabel}
            </Button>
            <AlertDialog.Close ref={cancel} render={<Button>{t('ui.cancel')}</Button>} />
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
