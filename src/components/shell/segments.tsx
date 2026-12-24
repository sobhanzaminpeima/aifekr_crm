'use client';

import { useId, type ReactNode } from 'react';

type SegmentsProps<Value extends string> = {
  label: string;
  value: Value;
  options: readonly { value: Value; label: string; icon?: ReactNode }[];
  onChange: (value: Value) => void;
};

/** A few choices side by side that work at once. Native radio buttons, so the keyboard just works. */
export function Segments<Value extends string>(props: SegmentsProps<Value>) {
  const name = useId();
  return (
    <fieldset className="flex w-fit max-w-full min-w-0 flex-wrap rounded-md border border-border">
      <legend className="sr-only">{props.label}</legend>
      {props.options.map(({ value, label, icon }) => (
        <label
          key={value}
          title={icon ? label : undefined}
          className="relative flex min-h-control min-w-control items-center justify-center rounded-md text-sm text-secondary hover:text-primary has-checked:bg-accent-soft has-checked:text-accent has-focus-visible:outline-2 has-focus-visible:outline-accent [&_svg]:size-5"
        >
          <input
            type="radio"
            name={name}
            value={value}
            defaultChecked={value === props.value}
            onChange={() => props.onChange(value)}
            className="sr-only"
          />
          {icon}
          <span className={icon ? 'sr-only' : 'px-3'}>{label}</span>
        </label>
      ))}
    </fieldset>
  );
}
