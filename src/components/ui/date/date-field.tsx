'use client';

import { useState } from 'react';
import { useT } from '@/lib/i18n/client';
import { calendarOf, clampDay, dayIn, limitProblem, type Day } from '@/lib/time';
import { Button } from '../button';
import { cx } from '../cx';
import { Field, inputClass, type FieldInfo } from '../field';
import { DatePopup } from './date-popup';
import { MonthView } from './month-view';
import { weekStartOf, type DateSettings } from './settings';
import { useDayInput } from './use-day-input';

type DateFieldProps = FieldInfo &
  DateSettings & {
    defaultValue?: Day;
    required?: boolean;
    disabled?: boolean;
    /** Null when the field is empty or wrong. */
    onChange?: (day: Day | null) => void;
  };

/**
 * A day, typed or chosen from a calendar. The form sends the text of the field; the server reads it
 * with readDay() and the same calendar and limits.
 */
export function DateField(props: DateFieldProps) {
  const { name, label, hint, error, required, disabled, defaultValue, onChange } = props;
  const t = useT();
  const calendar = props.calendar ?? calendarOf(t.locale);
  const settings = { ...props, calendar, weekStart: props.weekStart ?? weekStartOf(t.locale) };
  const { input, problem, show, day, settle, set } = useDayInput(calendar, settings, onChange);
  return (
    <Field {...{ name, label, hint, required }} error={error ?? problem}>
      {(control) => (
        <span className="relative grid">
          <input
            {...control}
            ref={input}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder={t('ui.date.placeholder')}
            defaultValue={show(defaultValue ?? null)}
            disabled={disabled}
            onBlur={settle}
            className={cx(inputClass, 'pe-11')}
          />
          <DatePopup {...{ label, disabled }} anchor={input} className="absolute inset-y-0 end-0">
            {(close) => (
              <DayChoice
                {...{ settings }}
                value={day()}
                onChoose={(chosen) => {
                  set(chosen);
                  close();
                }}
              />
            )}
          </DatePopup>
        </span>
      )}
    </Field>
  );
}

type DayChoiceProps = {
  settings: Parameters<typeof MonthView>[0]['settings'];
  value: Day | null;
  onChoose: (day: Day | null) => void;
};

function DayChoice({ settings, value, onChoose }: DayChoiceProps) {
  const t = useT();
  const [today] = useState(() => dayIn(new Date(), settings.zone));
  const [focused, setFocused] = useState(() =>
    clampDay(value ?? today, settings.min, settings.max),
  );
  return (
    <div className="grid gap-3">
      <MonthView
        {...{ settings, today, focused }}
        onFocusedChange={setFocused}
        selected={value && { from: value, to: value }}
        onPick={onChoose}
      />
      <div className="flex gap-3">
        <Button
          className="grow"
          disabled={limitProblem(today, settings) !== null}
          onClick={() => onChoose(today)}
        >
          {t('ui.date.today')}
        </Button>
        <Button className="grow" disabled={!value} onClick={() => onChoose(null)}>
          {t('ui.date.clear')}
        </Button>
      </div>
    </div>
  );
}
