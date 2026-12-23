'use client';

import { Menu as Base } from '@base-ui/react/menu';
import { Check, ChevronDown, ListFilter, Search, X } from 'lucide-react';
import { useId, useRef, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/choice';
import { cx } from '@/components/ui/cx';
import { Drawer } from '@/components/ui/overlay';
import { itemClass, popupClass } from '@/components/ui/popup';
import { useT } from '@/lib/i18n/client';
import { localDigits } from '@/lib/text/digits';

export type Filter = {
  id: string;
  label: string;
  options: readonly { value: string; label: string }[];
};
/** Filter → chosen values. Values of one filter widen the list, two filters narrow it. */
export type Chosen = Readonly<Record<string, readonly string[]>>;

/** Turns one value on or off. An empty filter disappears, so two equal choices look the same. */
export function toggle(chosen: Chosen, filter: string, value: string): Chosen {
  const before = chosen[filter] ?? [];
  const values = before.includes(value)
    ? before.filter((one) => one !== value)
    : [...before, value];
  const rest = Object.fromEntries(Object.entries(chosen).filter(([id]) => id !== filter));
  return values.length > 0 ? { ...rest, [filter]: values } : rest;
}

type FilterBarProps = {
  /** What is searched: «نام، شماره یا شهر». */
  searchHint: string;
  search: string;
  onSearch: (text: string) => void;
  filters: readonly Filter[];
  chosen: Chosen;
  onChange: (chosen: Chosen) => void;
  /** How many are left: «۲۳ مشتری». It is read out when it changes. */
  result: ReactNode;
};

/**
 * Search and filters above a list. Where there is room every filter is a menu; on a phone they are
 * together in a drawer. What is chosen stands below as words that can be taken away one by one.
 */
export function FilterBar(props: FilterBarProps) {
  const { searchHint, search, onSearch, filters, chosen, onChange, result } = props;
  const t = useT();
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const flip = (filter: string, value: string) => onChange(toggle(chosen, filter, value));
  const isOn = (filter: string, value: string) => chosen[filter]?.includes(value) ?? false;
  const active = filters.flatMap((filter) =>
    filter.options
      .filter((option) => isOn(filter.id, option.value))
      .map((option) => ({ filter, option })),
  );
  const count = active.length;
  return (
    <div role="search" className="@container grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 grow basis-40 @2xl:max-w-72">
          <label htmlFor={id} className="sr-only">
            {t('ui.filter.search')}: {searchHint}
          </label>
          <Search
            aria-hidden
            className="pointer-events-none absolute inset-y-0 start-3 my-auto size-5 text-secondary"
          />
          <input
            ref={field}
            id={id}
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            placeholder={searchHint}
            autoComplete="off"
            enterKeyHint="search"
            className="min-h-control w-full min-w-0 rounded-md border border-field-border bg-surface-1 ps-11 pe-11 text-md placeholder:text-muted lg:text-sm"
          />
          {search && (
            <button
              type="button"
              aria-label={t('ui.filter.clearSearch')}
              title={t('ui.filter.clearSearch')}
              onClick={() => {
                onSearch('');
                field.current?.focus();
              }}
              className="absolute inset-y-0 end-0 grid w-control place-items-center text-secondary hover:text-primary"
            >
              <X aria-hidden className="size-4" />
            </button>
          )}
        </div>
        <div role="group" aria-label={t('ui.filter.label')} className="contents">
          <div className="hidden flex-wrap gap-2 @2xl:flex">
            {filters.map((filter) => {
              const on = chosen[filter.id]?.length ?? 0;
              return (
                <Base.Root key={filter.id} modal={false}>
                  <Base.Trigger
                    render={
                      <Button className={cx(on > 0 && 'border-accent bg-accent-soft')}>
                        {filter.label}
                        {on > 0 && <span>({localDigits(on, t.locale)})</span>}
                        <ChevronDown aria-hidden />
                      </Button>
                    }
                  />
                  <Base.Portal>
                    <Base.Positioner sideOffset={4} align="start" className="z-50">
                      <Base.Popup
                        className={cx(
                          popupClass,
                          'max-h-(--available-height) min-w-48 overflow-y-auto outline-none',
                        )}
                      >
                        {filter.options.map((option) => (
                          <Base.CheckboxItem
                            key={option.value}
                            checked={isOn(filter.id, option.value)}
                            onCheckedChange={() => flip(filter.id, option.value)}
                            className={itemClass}
                          >
                            <span className="grid size-5 shrink-0 place-items-center rounded-sm border border-field-border">
                              <Base.CheckboxItemIndicator>
                                <Check aria-hidden className="size-4 text-accent" />
                              </Base.CheckboxItemIndicator>
                            </span>
                            {option.label}
                          </Base.CheckboxItem>
                        ))}
                      </Base.Popup>
                    </Base.Positioner>
                  </Base.Portal>
                </Base.Root>
              );
            })}
          </div>
          <div className="@2xl:hidden">
            <Drawer
              title={t('ui.filter.label')}
              trigger={
                <Button aria-label={count ? t('ui.filter.openCount', { count }) : undefined}>
                  <ListFilter aria-hidden />
                  {t('ui.filter.open')}
                  {count > 0 && ` (${localDigits(count, t.locale)})`}
                </Button>
              }
            >
              {filters.map((filter) => (
                <fieldset key={filter.id}>
                  <legend className="font-medium">{filter.label}</legend>
                  {filter.options.map((option) => (
                    <Checkbox
                      key={option.value}
                      name={`${filter.id}-${option.value}`}
                      label={option.label}
                      checked={isOn(filter.id, option.value)}
                      onChange={() => flip(filter.id, option.value)}
                    />
                  ))}
                </fieldset>
              ))}
            </Drawer>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <p role="status" className="me-2 text-sm text-secondary">
          {result}
        </p>
        {active.map(({ filter, option }) => (
          <button
            key={`${filter.id} ${option.value}`}
            type="button"
            onClick={() => {
              flip(filter.id, option.value);
              field.current?.focus();
            }}
            aria-label={t('ui.filter.remove', { name: `${filter.label}: ${option.label}` })}
            className="inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-md border border-border bg-surface-2 px-2.5 text-sm hover:border-field-border"
          >
            <span className="truncate">
              <span className="text-secondary">{filter.label}:</span> {option.label}
            </span>
            <X aria-hidden className="size-4 shrink-0" />
          </button>
        ))}
        {count > 1 && (
          <Button
            variant="quiet"
            onClick={() => {
              onChange({});
              field.current?.focus();
            }}
          >
            {t('ui.filter.clear')}
          </Button>
        )}
      </div>
    </div>
  );
}
