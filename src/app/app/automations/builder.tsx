'use client';

import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Form, SubmitButton, type FormResult } from '@/components/ui/form';
import { IconButton } from '@/components/ui/icon-button';
import { SelectField, TextArea, TextField } from '@/components/ui/text-field';
import type { ActionName, Field, Step } from '@/lib/automation/schema';
import { useT } from '@/lib/i18n/client';
import { createTranslate, type MessageKey } from '@/lib/i18n/translate';
import type { CurrencyCode } from '@/lib/money';
import { formatNumber } from '@/lib/text/digits';
import type { Messages } from '@/messages';
import type { Shape } from '@/messages/shape';
import { draftOf, emptyDraft, type Draft, type Stage } from './draft';
import { kindOf, Place } from './flow';

/** `fields` and `actions`: what makes sense after this start. */
export type EventChoice = {
  value: string;
  label: string;
  fields: readonly Field[];
  actions: readonly ActionName[];
};
type BuilderProps = {
  texts: Shape<Messages['automation']>;
  /** «تومان» */
  unit: string;
  action: (data: FormData) => Promise<FormResult>;
  isNew: boolean;
  events: readonly EventChoice[];
  stages: readonly Stage[];
  currency: CurrencyCode;
  initial: { name: string; trigger: string; steps: Step[] };
};

/** The steps, one under the other. What is typed here is read and checked on the server. */
export function Builder(props: BuilderProps) {
  const { action, isNew, texts, unit, events, stages, currency, initial } = props;
  const { locale } = useT();
  const t = useMemo(
    () =>
      createTranslate<Extract<MessageKey, `automation.${string}`>>(locale, { automation: texts }),
    [locale, texts],
  );
  const [trigger, setTrigger] = useState(initial.trigger);
  const [steps, setSteps] = useState<Draft[]>(() =>
    initial.steps.map((one, key) => draftOf(one, key, currency, locale)),
  );
  const next = useRef(initial.steps.length);
  const list = useRef<HTMLOListElement>(null);
  const after = events.find(({ value }) => value === trigger) ?? events[0]!;

  const change = (key: number, more: Partial<Draft>) =>
    setSteps((all) => all.map((one) => (one.key === key ? { ...one, ...more } : one)));
  const add = (kind: Draft['do']) => {
    const key = next.current++;
    const fresh = emptyDraft(key, kind, locale);
    if (kind === 'if') fresh.field = after.fields.at(-1)!;
    setSteps((all) => [...all, fresh]);
    // The new step is where the work goes on, also for a keyboard and a screen reader.
    requestAnimationFrame(() =>
      list.current?.querySelector<HTMLElement>(`[data-step="${key}"] :is(select, input)`)?.focus(),
    );
  };
  const move = (index: number, by: 1 | -1) =>
    setSteps((all) => {
      const copy = [...all];
      const [one] = copy.splice(index, 1);
      copy.splice(index + by, 0, one!);
      return copy;
    });
  const stageOptions = [
    { value: '', label: '—' },
    ...stages.map(({ id, name }) => ({ value: id, label: name })),
  ];

  function fields(one: Draft) {
    const { key } = one;
    const name = (field: string) => `s${key}_${field}`;
    if (one.do === 'if') {
      const fit = after.fields;
      const isFit = fit.includes(one.field);
      return (
        <>
          <SelectField
            required
            name={name('field')}
            label={t('automation.fields.label')}
            error={isFit ? undefined : t('automation.builder.unfit')}
            value={one.field}
            onChange={(event) => change(key, { field: event.target.value as Draft['field'] })}
            options={(isFit ? fit : [one.field, ...fit]).map((value) => ({
              value,
              label: t(`automation.fields.${value}`),
            }))}
          />
          {(one.field === 'amount_from' || one.field === 'amount_to') && (
            <TextField
              name={name('value')}
              kind="number"
              unit={unit}
              label={t('automation.fields.amount')}
              value={one.value}
              onChange={(event) => change(key, { value: event.target.value })}
              required
            />
          )}
          {(one.field === 'tag' || one.field === 'no_tag') && (
            <TextField
              name={name('value')}
              label={t('automation.fields.tagName')}
              value={one.value}
              maxLength={200}
              onChange={(event) => change(key, { value: event.target.value })}
              required
            />
          )}
          {one.field === 'stage' && (
            <SelectField
              required
              name={name('stage')}
              label={t('automation.fields.stageName')}
              value={one.stageId}
              onChange={(event) => change(key, { stageId: event.target.value })}
              options={stageOptions}
            />
          )}
        </>
      );
    }
    if (one.do === 'wait')
      return (
        <div className="grid grid-cols-2 gap-3">
          <TextField
            name={name('count')}
            kind="number"
            label={t('automation.wait.label')}
            value={one.count}
            onChange={(event) => change(key, { count: event.target.value })}
            required
          />
          <SelectField
            required
            name={name('unit')}
            label={t('automation.wait.unit')}
            value={one.unit}
            onChange={(event) => change(key, { unit: event.target.value as Draft['unit'] })}
            options={(['minutes', 'hours', 'days'] as const).map((value) => ({
              value,
              label: t(`automation.wait.${value}`),
            }))}
          />
        </div>
      );
    const kind = one.do;
    const fit = after.actions;
    const isFit = fit.includes(kind);
    const words = t('automation.builder.customer', { customer: '{customer}' });
    return (
      <>
        <SelectField
          required
          name={name('do')}
          label={t('automation.actions.label')}
          error={isFit ? undefined : t('automation.builder.unfit')}
          hint={kind === 'message' ? t('automation.actions.messageHint') : undefined}
          value={kind}
          onChange={(event) => change(key, { do: event.target.value as Draft['do'] })}
          options={(isFit ? fit : [kind, ...fit]).map((value) => ({
            value,
            label: t(`automation.actions.${value}`),
          }))}
        />
        {(kind === 'task' || kind === 'tell') && (
          <TextField
            name={name('text')}
            label={t(kind === 'task' ? 'automation.actions.taskTitle' : 'automation.actions.text')}
            hint={words}
            value={one.text}
            maxLength={200}
            onChange={(event) => change(key, { text: event.target.value })}
            required
          />
        )}
        {kind === 'task' && (
          <TextField
            name={name('days')}
            kind="number"
            label={t('automation.actions.days')}
            value={one.days}
            onChange={(event) => change(key, { days: event.target.value })}
            required
          />
        )}
        {kind === 'tell' && (
          <SelectField
            required
            name={name('to')}
            label={t('automation.actions.to')}
            value={one.to}
            onChange={(event) => change(key, { to: event.target.value as Draft['to'] })}
            options={(['owner', 'runner'] as const).map((value) => ({
              value,
              label: t(`automation.actions.${value}`),
            }))}
          />
        )}
        {(kind === 'note' || kind === 'message') && (
          <TextArea
            name={name('text')}
            label={t('automation.actions.text')}
            hint={words}
            rows={3}
            value={one.text}
            maxLength={1000}
            onChange={(event) => change(key, { text: event.target.value })}
            required
          />
        )}
        {kind === 'add_tag' && (
          <TextField
            name={name('value')}
            label={t('automation.fields.tagName')}
            value={one.value}
            maxLength={200}
            onChange={(event) => change(key, { value: event.target.value })}
            required
          />
        )}
        {kind === 'move' && (
          <SelectField
            required
            name={name('stage')}
            label={t('automation.fields.stageName')}
            value={one.stageId}
            onChange={(event) => change(key, { stageId: event.target.value })}
            options={stageOptions}
          />
        )}
      </>
    );
  }

  return (
    <Form action={action}>
      <div className="max-w-xl">
        <TextField
          name="name"
          label={t('automation.name')}
          defaultValue={initial.name}
          maxLength={100}
          required
        />
      </div>
      <input
        type="hidden"
        name="steps"
        value={JSON.stringify(steps, (name, value: unknown) =>
          name === 'key' ? undefined : value,
        )}
      />
      <section aria-label={t('automation.builder.title')}>
        <ol ref={list}>
          <Place kind="start" label={t('automation.builder.start')}>
            <SelectField
              required
              name="trigger"
              label={t('automation.when')}
              value={trigger}
              onChange={(event) => setTrigger(event.target.value)}
              options={events}
            />
          </Place>
          {steps.map((one, index) => {
            const number = formatNumber(index + 1, locale);
            return (
              <Place
                key={one.key}
                kind={kindOf(one.do)}
                label={t('automation.builder.step', { number })}
                stops={one.do === 'if' ? t('automation.builder.stops') : undefined}
              >
                <div
                  data-step={one.key}
                  className="grid gap-4 rounded-lg border border-border bg-surface p-4"
                >
                  {fields(one)}
                  <div className="flex gap-1">
                    <IconButton
                      icon={<ArrowUp aria-hidden />}
                      label={t('automation.builder.up', { number })}
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                    />
                    <IconButton
                      icon={<ArrowDown aria-hidden />}
                      label={t('automation.builder.down', { number })}
                      disabled={index === steps.length - 1}
                      onClick={() => move(index, 1)}
                    />
                    <IconButton
                      icon={<X aria-hidden />}
                      label={t('automation.builder.drop', { number })}
                      onClick={() => setSteps((all) => all.filter(({ key }) => key !== one.key))}
                    />
                  </div>
                </div>
              </Place>
            );
          })}
          <Place kind="end" label={t('automation.builder.end')} last>
            {steps.length < 20 && (
              <div
                role="group"
                aria-label={t('automation.builder.addLabel')}
                className="flex flex-wrap items-center gap-2"
              >
                <span aria-hidden className="text-sm">
                  {t('automation.builder.addLabel')}:
                </span>
                <Button onClick={() => add('if')}>{t('automation.builder.addIf')}</Button>
                <Button onClick={() => add('wait')}>{t('automation.builder.addWait')}</Button>
                <Button onClick={() => add('task')}>{t('automation.builder.addAction')}</Button>
              </div>
            )}
          </Place>
        </ol>
      </section>
      <div className="grid gap-3">
        <p className="text-sm text-secondary">{t('automation.builder.note')}</p>
        <div>
          <SubmitButton>
            {t(isNew ? 'automation.builder.saveNew' : 'automation.builder.save')}
          </SubmitButton>
        </div>
      </div>
    </Form>
  );
}
