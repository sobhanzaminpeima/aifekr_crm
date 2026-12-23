'use client';

import type { ComponentProps } from 'react';
import { cx } from './cx';
import { LabelText, useField, type FieldInfo } from './field';

const row = 'relative flex min-h-control w-fit items-center gap-3 text-sm has-disabled:text-muted';
const box = 'size-5 shrink-0 accent-action';

type ChoiceProps = Omit<ComponentProps<'input'>, 'name' | 'type'> & FieldInfo;

/** One yes or no that is sent with the form. */
export function Checkbox(props: ChoiceProps) {
  const { name, label, hint, error, className, ...rest } = props;
  const { control, notes } = useField({ name, hint, error }, rest.required);
  return (
    <div className="grid">
      <label className={cx(row, className)}>
        <input {...rest} {...control} type="checkbox" className={box} />
        {label}
      </label>
      {notes}
    </div>
  );
}

/** Something that is on or off, and usually works at once. */
export function Switch(props: ChoiceProps) {
  const { name, label, hint, error, className, ...rest } = props;
  const { control, notes } = useField({ name, hint, error }, rest.required);
  return (
    <div className="grid">
      <label className={cx(row, className)}>
        <input {...rest} {...control} type="checkbox" role="switch" className="peer sr-only" />
        <span
          aria-hidden
          className={cx(
            'flex h-6 w-11 shrink-0 items-center rounded-full border border-field-border bg-surface-2 p-0.5',
            'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent',
            'peer-checked:justify-end peer-checked:border-action peer-checked:bg-action',
            'peer-checked:*:bg-on-action peer-disabled:opacity-60',
          )}
        >
          <span className="size-4.5 rounded-full bg-field-border" />
        </span>
        {label}
      </label>
      {notes}
    </div>
  );
}

type RadioGroupProps = FieldInfo & {
  /** `detail` is a second line: a price, or why it cannot be chosen. */
  options: readonly { value: string; label: string; detail?: string; disabled?: boolean }[];
  defaultValue?: string;
  required?: boolean;
  /** For a choice that works at once, without a form. */
  onChange?: (value: string) => void;
};

export function RadioGroup(props: RadioGroupProps) {
  const { name, label, hint, error, options, defaultValue, required, onChange } = props;
  const { control, notes } = useField({ name, hint, error }, required);
  return (
    <fieldset
      aria-describedby={control['aria-describedby']}
      aria-invalid={control['aria-invalid']}
      role="radiogroup"
    >
      <legend className="text-sm font-medium">
        <LabelText label={label} required={required} />
      </legend>
      {options.map((option) => (
        <label key={option.value} className={row}>
          <input
            type="radio"
            name={name}
            value={option.value}
            defaultChecked={option.value === defaultValue}
            disabled={option.disabled}
            required={required}
            onChange={() => onChange?.(option.value)}
            className={box}
          />
          {option.detail ? (
            <span className="py-1.5">
              <span className="block">{option.label}</span>
              <span className="block text-secondary">{option.detail}</span>
            </span>
          ) : (
            option.label
          )}
        </label>
      ))}
      {notes}
    </fieldset>
  );
}
