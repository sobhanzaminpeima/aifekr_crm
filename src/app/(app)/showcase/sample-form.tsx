'use client';

import { useToast } from '@/components/ui/toast';
import { Checkbox, RadioGroup, Switch } from '@/components/ui/choice';
import { ComboboxField } from '@/components/ui/combobox-field';
import { Form, SubmitButton } from '@/components/ui/form';
import { SelectField, TextArea, TextField } from '@/components/ui/text-field';
import type { Messages } from '@/messages';
import type { Shape } from '@/messages/shape';
import { checkSample } from './actions';

export type Texts = Shape<Messages['showcase']>;

const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

export function SampleForm({ texts }: { texts: Texts['fields'] }) {
  const toast = useToast();
  return (
    <Form
      draft="showcase"
      className="max-w-lg"
      action={async (data) => {
        const { done, ...result } = await checkSample(data);
        if (done) toast({ text: done });
        return result;
      }}
    >
      <TextField name="name" label={texts.name} autoComplete="off" required />
      <TextField name="phone" label={texts.phone} hint={texts.phoneHint} kind="phone" required />
      <TextField name="amount" label={texts.amount} kind="amount" unit={texts.unit} required />
      <ComboboxField
        name="city"
        label={texts.city}
        hint={texts.cityHint}
        options={options(texts.cities)}
        required
      />
      <SelectField
        name="source"
        label={texts.source}
        placeholder={texts.choose}
        options={options(texts.sources)}
      />
      <TextArea name="note" label={texts.note} placeholder={texts.notePlaceholder} rows={3} />
      <RadioGroup
        name="delivery"
        label={texts.delivery}
        options={options(texts.deliveries)}
        defaultValue="post"
        required
      />
      <div>
        <Checkbox name="receipt" label={texts.agree} defaultChecked />
        <Switch name="reminder" label={texts.notify} defaultChecked />
      </div>
      <TextField name="code" label={texts.disabled} kind="code" defaultValue="C-1204" disabled />
      <div>
        <SubmitButton>{texts.send}</SubmitButton>
      </div>
    </Form>
  );
}
