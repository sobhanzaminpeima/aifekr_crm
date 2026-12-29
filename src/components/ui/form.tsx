'use client';

import { unstable_rethrow } from 'next/navigation';
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
  type SubmitEvent,
} from 'react';
import { useT } from '@/lib/i18n/client';
import { Button, type ButtonVariant } from './button';
import { cx } from './cx';
import { dropDraft, restoreDraft, saveDraft } from './draft';

/** The answer of a server action. Without errors and message, the work is done. */
export type FormResult = {
  /** Name of the field → what is wrong and how to fix it, in the language of the visitor. */
  errors?: Record<string, string>;
  /** A problem that belongs to no single field. */
  message?: string;
};

const FormContext = createContext<{ errors: Record<string, string>; busy: boolean }>({
  errors: {},
  busy: false,
});

export const useFieldError = (name: string): string | undefined =>
  useContext(FormContext).errors[name];

type FormProps = {
  action: (data: FormData) => Promise<FormResult | void>;
  onDone?: () => void;
  /** Keeps a draft under this name. After sign-in it must contain the ids of business and person. */
  draft?: string;
  className?: string;
  children: ReactNode;
};

/**
 * Sends the fields to a server action and shows its answer beside them. The action is not given to
 * <form action>, because React would then empty the fields also when the server refuses them.
 */
export function Form({ action, onDone, draft, className, children }: FormProps) {
  const t = useT();
  const form = useRef<HTMLFormElement>(null);
  const [busy, start] = useTransition();
  const [result, setResult] = useState<FormResult>({});
  const errors = result.errors ?? {};
  const count = Object.keys(errors).length;

  useEffect(() => {
    if (draft && form.current) restoreDraft(draft, form.current);
  }, [draft]);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    start(async () => {
      let answer: FormResult;
      try {
        answer = (await action(data)) ?? {};
      } catch (error) {
        unstable_rethrow(error); // a redirect of the action is not a problem
        answer = { message: t('ui.form.failed') };
      }
      start(() => setResult(answer));
      if (answer.message || Object.keys(answer.errors ?? {}).length > 0) return;
      if (draft) dropDraft(draft);
      onDone?.();
    });
  }

  // After an answer with errors, continue at the first field that needs work.
  useEffect(() => {
    if (result.errors) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [result]);

  return (
    <form
      ref={form}
      // Only for a click before the scripts have come: the fields must never get into the address.
      method="post"
      noValidate
      onSubmit={submit}
      onInput={() => draft && form.current && saveDraft(draft, form.current)}
      className={cx('grid gap-5', className)}
    >
      <div role="alert" className="empty:hidden">
        {(result.message || count > 0) && (
          <p className="rounded-md bg-danger-soft px-4 py-3 text-sm text-danger">
            {result.message ?? t('ui.form.problems', { count })}
          </p>
        )}
      </div>
      <FormContext value={{ errors, busy }}>{children}</FormContext>
    </form>
  );
}

export function SubmitButton(props: {
  children: ReactNode;
  variant?: ButtonVariant;
  large?: boolean;
}) {
  const { busy } = useContext(FormContext);
  return (
    <Button type="submit" variant={props.variant ?? 'primary'} large={props.large} busy={busy}>
      {props.children}
    </Button>
  );
}
