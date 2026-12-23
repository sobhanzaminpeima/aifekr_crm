'use client';

import { LayoutGrid } from 'lucide-react';
import NextLink from 'next/link';
import type { ReactNode } from 'react';

type Choice = {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
};

/** The tools of the preview, not a part of the product. They look different from every frame. */
export function ToolBar(props: {
  label: string;
  back: string;
  choices: readonly Choice[];
  children?: ReactNode;
}) {
  return (
    <section
      aria-label={props.label}
      className="flex shrink-0 items-center gap-2 border-b border-field-border bg-surface-3 px-2 text-sm lg:px-6"
    >
      <NextLink
        href="/preview"
        aria-label={props.back}
        title={props.back}
        className="grid size-control shrink-0 place-items-center rounded-sm"
      >
        <LayoutGrid aria-hidden className="size-5" />
      </NextLink>
      {props.choices.map(({ label, value, options, onChange }) => (
        <select
          key={label}
          aria-label={label}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-9 min-w-0 flex-1 rounded-sm border border-field-border bg-surface-1 px-2 text-sm sm:max-w-52"
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ))}
      {props.children}
    </section>
  );
}
