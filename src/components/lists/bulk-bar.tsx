'use client';

import { EllipsisVertical, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Menu } from '@/components/ui/menu';
import { useAct, type Answer } from '@/components/ui/use-act';
import { useT } from '@/lib/i18n/client';

export type BulkAction = { label: string; icon?: ReactNode; onSelect: () => Answer };

type BulkBarProps = {
  /** How many are chosen. Nothing chosen: no bar. */
  count: number;
  /** All that the filters leave, also on other pages. */
  total?: number;
  onAll?: () => void;
  onClear: () => void;
  /** The most used first. In a narrow place only this one stands in the bar. */
  actions: readonly BulkAction[];
};

/**
 * Work on several chosen things of a list. It stays in sight at the bottom of its list, above the menu
 * of a phone. Risky work, such as sending to many people, goes through an approval slip instead.
 */
export function BulkBar({ count, total, onAll, onClear, actions }: BulkBarProps) {
  const t = useT();
  const { act, busy, problem } = useAct();
  const [first, ...others] = actions;
  const items = others.map(({ onSelect, ...item }) => ({
    ...item,
    onSelect: () => act(onSelect),
  }));
  return (
    <div className="@container tall:sticky bottom-(--frame-bottom) z-10">
      {/* It is always in the page, or a screen reader would miss the first choice. */}
      <p role="status" className="sr-only">
        {count > 0 && t('ui.bulk.chosen', { count })}
      </p>
      {count > 0 && (
        <section
          aria-label={t('ui.bulk.label')}
          className="mb-2 grid gap-1 rounded-md border border-field-border bg-surface-1 p-2 shadow-float"
        >
          <p role="alert" className="px-2 text-sm text-danger empty:hidden">
            {problem}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <IconButton label={t('ui.bulk.clear')} icon={<X aria-hidden />} onClick={onClear} />
            <p aria-hidden className="grow text-sm font-medium">
              {t('ui.bulk.chosen', { count })}
            </p>
            {onAll && total !== undefined && total > count && (
              <Button variant="quiet" onClick={onAll} className="text-accent">
                {t('ui.bulk.all', { count: total })}
              </Button>
            )}
            {first && (
              <Button variant="primary" busy={busy} onClick={() => act(first.onSelect)}>
                {first.icon}
                {first.label}
              </Button>
            )}
            <div className="hidden flex-wrap gap-2 @2xl:flex">
              {others.map(({ label, icon, onSelect }) => (
                <Button key={label} onClick={() => act(onSelect)}>
                  {icon}
                  {label}
                </Button>
              ))}
            </div>
            {others.length > 0 && (
              <div className="@2xl:hidden">
                <Menu
                  items={items}
                  trigger={
                    <IconButton
                      variant="secondary"
                      label={t('ui.bulk.more')}
                      icon={<EllipsisVertical aria-hidden />}
                    />
                  }
                />
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
