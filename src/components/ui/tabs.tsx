'use client';

import { Tabs as Base } from '@base-ui/react/tabs';
import type { ReactNode } from 'react';
import { useT } from '@/lib/i18n/client';
import { localDigits } from '@/lib/text/digits';

type Tab = {
  value: string;
  label: string;
  /** How many things are in it. */ count?: number;
  content: ReactNode;
};

type TabsProps = {
  label: string;
  tabs: readonly Tab[];
  /** The part that is open at first, for example from the address. Without it, the first one. */
  initial?: string;
};

/** Parts of one page. Arrow keys follow the direction of the page. */
export function Tabs({ label, tabs, initial }: TabsProps) {
  const t = useT();
  return (
    <Base.Root defaultValue={(tabs.find(({ value }) => value === initial) ?? tabs[0])?.value}>
      <Base.List aria-label={label} className="flex overflow-x-auto border-b border-border">
        {tabs.map((tab) => (
          <Base.Tab
            key={tab.value}
            value={tab.value}
            className="min-h-control shrink-0 border-b-2 border-transparent px-4 text-sm text-secondary -outline-offset-2 hover:text-primary data-active:border-accent data-active:font-medium data-active:text-primary"
          >
            {tab.label}
            {tab.count !== undefined && ` (${localDigits(tab.count, t.locale)})`}
          </Base.Tab>
        ))}
      </Base.List>
      {tabs.map((tab) => (
        <Base.Panel key={tab.value} value={tab.value} className="pt-4">
          {tab.content}
        </Base.Panel>
      ))}
    </Base.Root>
  );
}
