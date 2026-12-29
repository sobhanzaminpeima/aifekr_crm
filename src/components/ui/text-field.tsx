'use client';

import { ChevronDown } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { cx } from './cx';
import { Field, inputClass, type FieldInfo } from './field';

type Kind = 'text' | 'phone' | 'email' | 'password' | 'number' | 'amount' | 'code' | 'once' | 'url';
type Own = 'name' | 'type' | 'inputMode' | 'dir';

/** What is typed decides the keyboard of the phone and the direction. */
const kinds: Record<
  Kind,
  Pick<ComponentProps<'input'>, 'type' | 'autoComplete' | 'dir' | 'inputMode'>
> = {
  text: { type: 'text' },
  phone: { type: 'tel', autoComplete: 'tel', dir: 'ltr' },
  email: { type: 'email', autoComplete: 'email', dir: 'ltr' },
  password: { type: 'password', dir: 'ltr' },
  number: { type: 'text', inputMode: 'numeric' },
  amount: { type: 'text', inputMode: 'decimal' },
  code: { type: 'text', dir: 'ltr' },
  url: { type: 'url', dir: 'ltr' },
  // The phone offers the code of the message that has just arrived.
  once: { type: 'text', inputMode: 'numeric', autoComplete: 'one-time-code', dir: 'ltr' },
};

type TextFieldProps = Omit<ComponentProps<'input'>, Own> &
  FieldInfo & {
    kind?: Kind;
    /** A unit after the value, for example «تومان». */
    unit?: string;
  };

export function TextField(props: TextFieldProps) {
  const { name, label, hint, error, kind = 'text', unit, className, required, ...rest } = props;
  return (
    <Field {...{ name, label, hint, error, required }}>
      {(control) => (
        <span className="relative grid">
          <input
            {...kinds[kind]}
            {...rest}
            {...control}
            aria-describedby={
              cx(control['aria-describedby'], unit && `${control.id}-unit`) || undefined
            }
            className={cx(
              inputClass,
              kinds[kind].dir === 'ltr' && 'rtl:text-end',
              unit && 'pe-16',
              className,
            )}
          />
          {unit && (
            <span
              id={`${control.id}-unit`}
              className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-sm text-secondary"
            >
              {unit}
            </span>
          )}
        </span>
      )}
    </Field>
  );
}

export function TextArea(props: Omit<ComponentProps<'textarea'>, 'name'> & FieldInfo) {
  const { name, label, hint, error, className, required, rows = 4, ...rest } = props;
  return (
    <Field {...{ name, label, hint, error, required }}>
      {(control) => (
        <textarea {...rest} {...control} rows={rows} className={cx(inputClass, className)} />
      )}
    </Field>
  );
}

type SelectFieldProps = Omit<ComponentProps<'select'>, 'name' | 'children'> &
  FieldInfo & { options: readonly { value: string; label: string }[]; placeholder?: ReactNode };

/** The list of the phone or the browser itself. For a long list use ComboboxField. */
export function SelectField(props: SelectFieldProps) {
  const { name, label, hint, error, className, required, options, placeholder, ...rest } = props;
  return (
    <Field {...{ name, label, hint, error, required }}>
      {(control) => (
        <span className="relative grid">
          <select
            {...rest}
            {...control}
            className={cx(inputClass, 'appearance-none pe-11', className)}
          >
            {placeholder && <option value="">{placeholder}</option>}
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden
            className="pointer-events-none absolute inset-y-0 end-3 my-auto size-5 text-secondary"
          />
        </span>
      )}
    </Field>
  );
}
