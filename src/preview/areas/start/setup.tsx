'use client';

import { ArrowRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox, RadioGroup } from '@/components/ui/choice';
import { Form, SubmitButton, type FormResult } from '@/components/ui/form';
import { Meter } from '@/components/ui/meter';
import { SelectField, TextField } from '@/components/ui/text-field';
import { cleanLine } from '@/lib/text/normalize';
import { start } from '@/messages/preview';
import { fa } from '../../business/data';
import { fill } from '../../parts/text';
import { usePlace } from '../use-place';
import { Ready } from './ready';
import { Step } from '@/components/shell/step';

const text = start.setup;
export type Channel = keyof typeof text.channels.options;
const CHANNELS = Object.keys(text.channels.options) as Channel[];
export type Answers = { name: string; industry: string; region: string; channels: Channel[] };

const nothing: Answers = { name: '', industry: '', region: '', channels: [] };
const half: Answers = {
  ...nothing,
  name: text.name.sample,
  industry: text.industry.options[0],
};

type Question = {
  title: string;
  text: string;
  save?: string;
  fields: (now: Answers) => ReactNode;
  /** The answer, or what is wrong with it. */
  read: (data: FormData) => Partial<Answers> | { errors: Record<string, string> };
};
const lineOf = (data: FormData, name: string) => cleanLine(String(data.get(name) ?? ''));

const questions: readonly Question[] = [
  {
    ...text.name,
    fields: ({ name }) => (
      <TextField
        name="name"
        label={text.name.label}
        required
        defaultValue={name}
        autoComplete="organization"
      />
    ),
    read: (data) => {
      const name = lineOf(data, 'name');
      return name ? { name } : { errors: { name: text.name.problem } };
    },
  },
  {
    ...text.industry,
    fields: ({ industry }) => (
      <SelectField
        name="industry"
        label={text.industry.label}
        required
        defaultValue={industry}
        placeholder={text.industry.placeholder}
        options={text.industry.options.map((value) => ({ value, label: value }))}
      />
    ),
    read: (data) => {
      const industry = lineOf(data, 'industry');
      return industry ? { industry } : { errors: { industry: text.industry.problem } };
    },
  },
  {
    ...text.region,
    fields: ({ region }) => (
      <RadioGroup
        name="region"
        label={text.region.label}
        required
        defaultValue={region}
        options={[
          { value: 'iran', label: text.region.iran, detail: text.region.iranText },
          { value: 'abroad', label: text.region.abroad, detail: text.region.abroadText },
        ]}
      />
    ),
    read: (data) => {
      const region = lineOf(data, 'region');
      return region ? { region } : { errors: { region: text.region.problem } };
    },
  },
  {
    ...text.channels,
    fields: ({ channels }) => (
      <div role="group" aria-label={text.channels.title}>
        {CHANNELS.map((channel) => (
          <Checkbox
            key={channel}
            name={channel}
            label={text.channels.options[channel]}
            defaultChecked={channels.includes(channel)}
          />
        ))}
      </div>
    ),
    // None is an answer too: somebody may only sell in a shop.
    read: (data) => ({ channels: CHANNELS.filter((channel) => data.has(channel)) }),
  },
];
const RESUME_AT = 2;

/** Four questions, one at a time, each with a way back. Then the Setup agent suggests the rest. */
export function Setup() {
  const resumed = usePlace().state === 'resume';
  const first = resumed ? RESUME_AT : 0;
  const [step, setStep] = useState(first);
  const [answers, setAnswers] = useState(resumed ? half : nothing);
  const [moved, setMoved] = useState(false);
  const go = (next: number) => {
    setMoved(true);
    setStep(next);
  };
  const question = questions[step];
  if (!question) return <Ready answers={answers} onBack={() => go(step - 1)} />;

  async function save(data: FormData): Promise<FormResult | void> {
    const answer = question!.read(data);
    if ('errors' in answer) return answer;
    setAnswers({ ...answers, ...answer });
    go(step + 1);
  }
  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <p className="text-sm text-secondary">
          {fill(text.progress, fa, { step: step + 1, count: questions.length })}
        </p>
        <Meter percent={((step + 1) * 100) / questions.length} />
        {resumed && !moved && (
          <p role="status" className="text-sm">
            {text.resumed}
          </p>
        )}
      </div>
      <Step key={step} title={question.title} text={question.text} moved={moved}>
        <Form action={save}>
          {question.fields(answers)}
          <div className="flex flex-wrap gap-3">
            <SubmitButton>{question.save ?? text.next}</SubmitButton>
            {step > 0 && (
              <Button variant="quiet" onClick={() => go(step - 1)}>
                <ArrowRight aria-hidden className="ltr:-scale-x-100" />
                {text.back}
              </Button>
            )}
          </div>
        </Form>
      </Step>
    </div>
  );
}
