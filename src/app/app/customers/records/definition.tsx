'use client';
import { useState, useRef } from 'react';
import { Checkbox } from '@/components/ui/choice';
import { TextField, SelectField } from '@/components/ui/text-field';
import { Button } from '@/components/ui/button';
import { SubmitButton, Form } from '@/components/ui/form';
import { submitRecord } from './actions';

type Props = {
  business: string;
  options: { label: string; value: string }[];
  labels: {
    kindName: string;
    one: string;
    fieldName: string;
    fieldType: string;
    choices: string;
    restricted: string;
    addField: string;
    removeField: string;
    define: string;
  };
};
export function Definition({ business, options, labels }: Props) {
  const seq = useRef(1);
  const [fields, setFields] = useState([{ key: 0, type: 'text' }]);
  return (
    <Form action={submitRecord.bind(null, business, 'define')}>
      <TextField name="name" label={labels.kindName} maxLength={80} required />
      <Checkbox name="single" label={labels.one} />
      {fields.map(({ key, type }) => (
        <fieldset key={key} className="grid min-w-0 gap-3 border-t border-border py-3">
          <input type="hidden" name="index" value={key} />
          <TextField label={labels.fieldName} name={'label' + key} maxLength={80} required />
          <SelectField
            name={'type' + key}
            label={labels.fieldType}
            options={options}
            value={type}
            required
            onChange={(e) =>
              setFields(fields.map((f) => (f.key === key ? { key, type: e.target.value } : f)))
            }
          />
          {type === 'choice' && (
            <TextField name={'choices' + key} label={labels.choices} required />
          )}
          <Checkbox name={'restricted' + key} label={labels.restricted} />
          {fields.length > 1 && (
            <Button
              type="button"
              variant="quiet"
              onClick={() => setFields(fields.filter((f) => f.key !== key))}
            >
              {labels.removeField}
            </Button>
          )}
        </fieldset>
      ))}
      {fields.length < 32 && (
        <Button
          type="button"
          variant="secondary"
          onClick={() => setFields([...fields, { key: seq.current++, type: 'text' }])}
        >
          {labels.addField}
        </Button>
      )}
      <SubmitButton>{labels.define}</SubmitButton>
    </Form>
  );
}
