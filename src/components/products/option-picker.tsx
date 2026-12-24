'use client';

import { useId } from 'react';
import { cx } from '@/components/ui/cx';
import { useT } from '@/lib/i18n/client';

export type PickOption = {
  value: string;
  name: string;
  /** The colour of the product itself, for example "#f3e9d2". */
  colour?: string;
  /** Sold out: it stays in sight, but cannot be chosen. */
  none?: boolean;
};

type OptionPickerProps = {
  /** «رنگ» or «سایز». */
  label: string;
  options: readonly PickOption[];
  value?: string;
  onChange: (value: string) => void;
  /** Something is missing: «سایز را انتخاب کنید.» */
  error?: string;
};

/**
 * One choice of a buyer: the colour or the size. Native radio buttons, so the arrow keys work. What
 * is sold out is crossed out and says so, not only by its colour.
 */
export function OptionPicker({ label, options, value, onChange, error }: OptionPickerProps) {
  const t = useT();
  const id = useId();
  const chosen = options.find((option) => option.value === value);
  return (
    <fieldset
      role="radiogroup"
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? id : undefined}
      className="grid min-w-0 gap-2"
    >
      <legend className="pb-2 text-sm">
        <span className="font-medium">{label}</span>
        {chosen && <span aria-hidden>: {chosen.name}</span>}
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option.value}
            title={option.none ? t('ui.variants.none') : undefined}
            className={cx(
              'relative flex min-h-control min-w-14 items-center justify-center gap-2 rounded-md border px-3 text-sm',
              'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent',
              option.none
                ? 'border-dashed border-field-border text-muted'
                : 'border-field-border hover:bg-surface-2 has-checked:border-accent has-checked:bg-accent-soft has-checked:font-bold',
            )}
          >
            <input
              type="radio"
              name={`${id}-option`}
              value={option.value}
              checked={option.value === value}
              disabled={option.none}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {option.colour && (
              <svg aria-hidden viewBox="0 0 20 20" className="size-5 shrink-0 stroke-field-border">
                <circle cx="10" cy="10" r="9" fill={option.colour} />
              </svg>
            )}
            <bdi className={option.none ? 'line-through' : undefined}>{option.name}</bdi>
            {option.none && <span className="sr-only"> ({t('ui.variants.none')})</span>}
          </label>
        ))}
      </div>
      {error && (
        <p id={id} role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
