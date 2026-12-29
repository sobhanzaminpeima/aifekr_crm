'use client';

import { useId, type ReactNode } from 'react';
import { useT } from '@/lib/i18n/client';
import { cx } from './cx';
import { useFieldError } from './form';

export type FieldInfo = {
  name: string;
  label: string;
  hint?: ReactNode;
  /** An error known by the page. Errors from the server arrive through <Form>. */
  error?: string;
};

export type ControlProps = {
  id: string;
  name: string;
  required?: boolean;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
};

/** The error and the hint below a control, and the attributes that connect them to it. */
export function useField({ name, hint, error }: Omit<FieldInfo, 'label'>, required?: boolean) {
  const id = useId();
  const sent = useFieldError(name);
  const problem = error ?? sent;
  const control: ControlProps = {
    id,
    name,
    required,
    'aria-describedby': cx(hint ? `${id}-hint` : null, problem && `${id}-error`) || undefined,
    'aria-invalid': problem ? true : undefined,
  };
  const notes = (
    <>
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-secondary">
          {hint}
        </p>
      )}
      {problem && (
        <p id={`${id}-error`} className="text-sm text-danger">
          {problem}
        </p>
      )}
    </>
  );
  return { control, notes };
}

/** Marks what may stay empty. Required is the normal case and gets no star. */
export function LabelText({ label, required }: { label: string; required?: boolean }) {
  const t = useT();
  return (
    <>
      {label}
      {!required && (
        // Whoever searches knows that nothing has to be filled in.
        <span className="font-normal text-muted in-[form[role=search]]:hidden">
          {' '}
          ({t('ui.optional')})
        </span>
      )}
    </>
  );
}

type FieldProps = FieldInfo & {
  required?: boolean;
  children: (control: ControlProps) => ReactNode;
};

/** Label above, control, hint and error below. */
export function Field({ label, required, children, ...info }: FieldProps) {
  const { control, notes } = useField(info, required);
  return (
    <div className="grid min-w-0 gap-1.5">
      <label htmlFor={control.id} className="justify-self-start text-sm font-medium">
        <LabelText label={label} required={required} />
      </label>
      {children(control)}
      {notes}
    </div>
  );
}

/** 16 px on phones, because iPhones zoom into a smaller field. */
export const inputClass =
  'min-h-control w-full min-w-0 rounded-md border border-field-border bg-surface-1 px-3 py-2 text-md lg:text-sm placeholder:text-muted aria-invalid:border-danger disabled:bg-surface-2 disabled:text-muted';
