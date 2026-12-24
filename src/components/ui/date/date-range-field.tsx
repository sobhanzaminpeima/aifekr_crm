'use client';

import { useRef, useState } from 'react';
import { useT } from '@/lib/i18n/client';
import {
  calendarOf,
  clampDay,
  dayIn,
  namedRange,
  RANGES,
  type Day,
  type DayRange,
} from '@/lib/time';
import { Button } from '../button';
import { inputClass, LabelText, useField, type FieldInfo } from '../field';
import { DatePopup } from './date-popup';
import { focusDay, MonthView } from './month-view';
import { weekStartOf, type DateSettings } from './settings';
import { useDayInput } from './use-day-input';

type DateRangeFieldProps = FieldInfo &
  DateSettings & {
    defaultValue?: DayRange;
    required?: boolean;
    disabled?: boolean;
    /** Null until both days are there and in the right order. */
    onChange?: (range: DayRange | null) => void;
  };

/**
 * A first and a last day, both included. The form sends two texts, `nameFrom` and `nameTo`; the
 * server reads each with readDay() and checks their order. rangeInstants() makes them UTC limits.
 */
export function DateRangeField(props: DateRangeFieldProps) {
  const { name, label, hint, error, required, disabled, defaultValue, onChange } = props;
  const t = useT();
  const calendar = props.calendar ?? calendarOf(t.locale);
  const settings = { ...props, calendar, weekStart: props.weekStart ?? weekStartOf(t.locale) };
  const row = useRef<HTMLDivElement>(null);
  const [isTurned, setTurned] = useState(false);

  const from = useDayInput(calendar, settings, settled);
  const to = useDayInput(calendar, settings, settled);
  function range(): DayRange | null {
    const days = { from: from.day(), to: to.day() };
    return days.from && days.to ? { from: days.from, to: days.to } : null;
  }
  function settled() {
    const now = range();
    const turned = now !== null && now.from > now.to;
    setTurned(turned);
    onChange?.(turned ? null : now);
  }

  const wrongOrder = isTurned ? t('ui.date.problems.order') : undefined;
  const first = useField({ name: `${name}From`, hint, error: error ?? from.problem }, required);
  const last = useField({ name: `${name}To`, error: to.problem ?? wrongOrder }, required);
  const parts = [
    { ...from, field: first, label: t('ui.date.from'), value: defaultValue?.from },
    { ...to, field: last, label: t('ui.date.to'), value: defaultValue?.to },
  ];
  return (
    <fieldset className="grid min-w-0 gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">
        <LabelText label={label} required={required} />
      </legend>
      <div ref={row} className="flex items-end gap-2">
        {parts.map((part) => (
          <div key={part.field.control.name} className="grid min-w-0 grow basis-0 gap-1">
            <label htmlFor={part.field.control.id} className="text-sm text-secondary">
              {part.label}
            </label>
            <input
              {...part.field.control}
              ref={part.input}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder={t('ui.date.placeholder')}
              defaultValue={part.show(part.value ?? null)}
              disabled={disabled}
              onBlur={part.settle}
              className={inputClass}
            />
          </div>
        ))}
        <DatePopup
          {...{ label, disabled }}
          anchor={row}
          className="h-control border border-field-border bg-surface-1 disabled:bg-surface-2"
        >
          {(close) => (
            <RangeChoice
              settings={settings}
              value={range()}
              onChoose={(chosen) => {
                from.set(chosen?.from ?? null, true);
                to.set(chosen?.to ?? null);
                close();
              }}
            />
          )}
        </DatePopup>
      </div>
      {first.notes}
      {last.notes}
    </fieldset>
  );
}

type RangeChoiceProps = {
  settings: Parameters<typeof MonthView>[0]['settings'];
  value: DayRange | null;
  onChoose: (range: DayRange | null) => void;
};

const chipClass =
  'px-3 aria-pressed:border-action aria-pressed:bg-accent-soft aria-pressed:text-accent';

function RangeChoice({ settings, value, onChoose }: RangeChoiceProps) {
  const { zone, calendar, weekStart, min, max } = settings;
  const t = useT();
  const body = useRef<HTMLDivElement>(null);
  const [today] = useState(() => dayIn(new Date(), zone));
  const [focused, setFocused] = useState(() => clampDay(value?.from ?? today, min, max));
  /** The first chosen day, while the last one is still missing. */
  const [start, setStart] = useState<Day | null>(null);

  const inOrder = (a: Day, b: Day): DayRange => (a <= b ? { from: a, to: b } : { from: b, to: a });
  const shown = start ? inOrder(start, focused) : value;
  // A period that is partly outside the limits is cut; one that is wholly outside is not offered.
  const presets = RANGES.map((name) => {
    const { from, to } = namedRange(name, today, calendar, weekStart);
    const isOut = (min && to < min) || (max && from > max);
    return {
      name,
      range: isOut ? null : { from: clampDay(from, min, max), to: clampDay(to, min, max) },
    };
  });
  const active =
    value &&
    !start &&
    (presets.find(({ range }) => range?.from === value.from && range.to === value.to)?.name ??
      'custom');

  return (
    <div ref={body} className="grid gap-3">
      <div role="group" aria-label={t('ui.date.ranges.label')} className="flex flex-wrap gap-2">
        {presets.map(({ name, range }) => (
          <Button
            key={name}
            disabled={!range}
            aria-pressed={active === name}
            className={chipClass}
            onClick={() => onChoose(range)}
          >
            {t(`ui.date.ranges.${name}`)}
          </Button>
        ))}
        <Button
          aria-pressed={active === 'custom' || start !== null}
          className={chipClass}
          onClick={() => {
            setStart(null);
            focusDay(body.current)?.focus();
          }}
        >
          {t('ui.date.ranges.custom')}
        </Button>
      </div>
      <p aria-live="polite" className="text-sm text-secondary">
        {t(start ? 'ui.date.pickTo' : 'ui.date.pickFrom')}
      </p>
      <MonthView
        range
        {...{ settings, today, focused }}
        onFocusedChange={setFocused}
        selected={shown}
        onPick={(day) => (start ? onChoose(inOrder(start, day)) : setStart(day))}
      />
      <Button disabled={!value && !start} onClick={() => onChoose(null)}>
        {t('ui.date.clear')}
      </Button>
    </div>
  );
}
