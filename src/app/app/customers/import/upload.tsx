'use client';
import { useState } from 'react';
import { Form, SubmitButton } from '@/components/ui/form';
import { SelectField } from '@/components/ui/text-field';
import { localDigits } from '@/lib/text/digits';
import { useT } from '@/lib/i18n/client';
import type { crm } from '@/messages/fa/crm';
import { intake, type Inspection } from './actions';
type Option = { label: string; value: string };
export function Upload({
  business,
  branches,
  prior,
  labels,
}: {
  business: string;
  branches: Option[];
  prior: Option[];
  labels: Record<keyof typeof crm, string | object> & { columns: Record<string, string> };
}) {
  const { locale } = useT();
  const text = (key: keyof typeof crm) => String(labels[key]);
  const [step, set] = useState<Inspection>();
  const [card, setCard] = useState(false);
  const options = (names: (keyof typeof crm)[]) =>
    names.map((value) => ({ value, label: text(value) }));
  return (
    <Form
      action={async (data) => {
        const result = await intake(business, step ? 'preview' : 'inspect', data);
        if (result.inspection) set(result.inspection);
        return { message: result.message };
      }}
    >
      <label className="grid gap-2">
        {text('sourceFile')}
        <input
          className="min-w-0 max-w-full text-sm"
          type="file"
          name="file"
          accept=".csv,.xlsx,.vcf"
          required
          onChange={(e) => {
            set(undefined);
            setCard(e.target.files?.[0]?.name.toLowerCase().endsWith('.vcf') ?? false);
          }}
        />
      </label>
      <SelectField name="branchId" label={text('branch')} options={branches} required />
      <SelectField
        name="policy"
        label={text('duplicatesPolicy')}
        options={[
          { value: 'skip', label: text('skipDup') },
          { value: 'keep', label: text('keepDup') },
        ]}
        required
      />
      <SelectField
        name="encoding"
        label={text('charset')}
        onChange={() => set(undefined)}
        options={[
          { value: '', label: text('detect') },
          ...['utf-8', 'utf-16le', 'utf-16be', 'windows-1256'].map((value) => ({
            label: value,
            value,
          })),
        ]}
      />
      {!!prior.length && !card && (
        <SelectField
          name="prior"
          label={text('savedMap')}
          onChange={() => set(undefined)}
          options={[{ value: '', label: text('detect') }, ...prior]}
        />
      )}
      {step && !card && (
        <fieldset className="grid min-w-0 gap-3">
          <legend>{text('fieldMap')}</legend>
          {step.headers.map((label, i) => (
            <SelectField
              key={i}
              name={'field-' + i}
              label={label || localDigits(i + 1, locale)}
              defaultValue={new Map(step.fields).get(i) ?? ''}
              options={[
                { value: '', label: text('ignore') },
                ...Object.entries(labels.columns).map(([value, label]) => ({ value, label })),
              ]}
            />
          ))}
          {!!step.questions.length && <p role="status">{text('ambiguous')}</p>}
          {step.questions.map(({ column, kind }) => (
            <SelectField
              key={kind + column}
              name={kind + '-' + column}
              label={
                (step.headers[column] || localDigits(column + 1, locale)) +
                ' · ' +
                text(kind === 'amount_unit' ? 'unitQuestion' : 'orderQuestion')
              }
              placeholder={text('ambiguous')}
              required
              options={
                kind === 'amount_unit'
                  ? options(['toman', 'rial'])
                  : kind === 'yearLast'
                    ? options(['dmy', 'mdy'])
                    : options(['jalali', 'gregorian']).flatMap((c) =>
                        options(['ymd', 'mdy', 'dmy']).map((o) => ({
                          value: c.value + '-' + o.value,
                          label: c.label + ' · ' + o.label,
                        })),
                      )
              }
            />
          ))}
        </fieldset>
      )}
      <SubmitButton>{text(step ? 'savePreview' : 'previewFile')}</SubmitButton>
    </Form>
  );
}
