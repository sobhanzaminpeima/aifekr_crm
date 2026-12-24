'use client';

import { LayoutGrid } from 'lucide-react';
import NextLink from 'next/link';
import type { ReactNode } from 'react';

type Choice = {
  label: string;
  value: string;
  /** «مدیریت: مدل‌های AI» stands as «مدل‌های AI» in the group «مدیریت». */
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
};

type Options = Choice['options'];
/** Neighbours with the same words before the colon belong together, so the closed field stays short. */
function groupsOf(options: Options) {
  const groups: { group?: string; items: Options[number][] }[] = [];
  for (const { value, label } of options) {
    const [group, name] = label.includes(': ') ? label.split(': ') : [undefined, label];
    if (!groups.length || groups.at(-1)!.group !== group) groups.push({ group, items: [] });
    groups.at(-1)!.items.push({ value, label: name! });
  }
  return groups;
}

/** The tools of the preview, not a part of the product. They look different from every frame. */
export function ToolBar(props: {
  label: string;
  back: string;
  choices: readonly Choice[];
  children?: ReactNode;
}) {
  return (
    <section
      data-preview-tools
      aria-label={props.label}
      className="flex shrink-0 flex-wrap items-center gap-2 border-b border-field-border bg-surface-3 px-2 text-sm lg:px-6"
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
          className="h-9 min-w-0 flex-auto rounded-sm border border-field-border bg-surface-1 px-1 text-sm field-sizing-content sm:flex-none sm:px-2"
        >
          {groupsOf(options).map(({ group, items }) => {
            const choices = items.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ));
            return group ? (
              <optgroup key={group} label={group}>
                {choices}
              </optgroup>
            ) : (
              choices
            );
          })}
        </select>
      ))}
      {props.children}
    </section>
  );
}
