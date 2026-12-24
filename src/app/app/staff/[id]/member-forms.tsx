'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Form, SubmitButton } from '@/components/ui/form';
import { SelectField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import type { Messages } from '@/messages';
import type { Shape } from '@/messages/shape';
import { closeMember, giveOwnership, openMember, savePlace } from '../actions';
import { Ask } from '../ask';
import {
  PlaceFields,
  withLists,
  type PlaceNow,
  type PlaceOptions,
  type PlaceTexts,
} from '../place-fields';

type PlaceFormProps = {
  memberId: string;
  save: string;
  saved: string;
  texts: PlaceTexts;
  options: PlaceOptions;
  now: PlaceNow;
};

export function PlaceForm({ memberId, save, saved, texts, options, now }: PlaceFormProps) {
  const toast = useToast();
  return (
    <Form
      className="max-w-lg"
      action={(data) => savePlace(memberId, withLists(data, 'branches'))}
      onDone={() => toast({ text: saved })}
    >
      <PlaceFields texts={texts} options={options} now={now} />
      <div>
        <SubmitButton>{save}</SubmitButton>
      </div>
    </Form>
  );
}

type CloseFormProps = {
  memberId: string;
  records: string;
  receivers: { value: string; label: string }[];
  texts: Shape<Messages['staff']>['member'];
  title: string;
  done: string;
  /** Shown when nobody is chosen. */
  problem: string;
};

/** First the colleague who gets the work, then the question. */
export function CloseForm(props: CloseFormProps) {
  const { memberId, records, receivers, texts, title, done, problem } = props;
  const [answer, setAnswer] = useState<FormData>();
  return (
    <>
      <Form
        className="max-w-lg"
        action={async (data) => {
          if (!data.get('receiver')) return { errors: { receiver: problem } };
          setAnswer(data);
        }}
      >
        <SelectField
          name="receiver"
          label={texts.receiver}
          hint={records}
          placeholder={texts.choose}
          options={receivers}
          required
        />
        <div>
          <SubmitButton variant="danger">{texts.close}</SubmitButton>
        </div>
      </Form>
      <Ask
        open={answer !== undefined}
        onOpenChange={(open) => !open && setAnswer(undefined)}
        title={title}
        text={texts.closeAskText}
        confirmLabel={texts.close}
        done={done}
        work={async () => {
          if (answer) return closeMember(memberId, answer);
        }}
      />
    </>
  );
}

type AskButtonProps = {
  what: 'open' | 'ownership';
  memberId: string;
  label: string;
  title: string;
  text: string;
  done: string;
};

export function AskButton({ what, memberId, label, title, text, done }: AskButtonProps) {
  return (
    <div>
      <Ask
        trigger={<Button variant={what === 'ownership' ? 'danger' : 'secondary'}>{label}</Button>}
        title={title}
        text={text}
        confirmLabel={label}
        done={done}
        work={() => (what === 'open' ? openMember(memberId) : giveOwnership(memberId))}
      />
    </div>
  );
}
