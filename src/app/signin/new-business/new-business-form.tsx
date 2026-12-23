'use client';

import { RadioGroup } from '@/components/ui/choice';
import { Form, SubmitButton } from '@/components/ui/form';
import { SelectField, TextField } from '@/components/ui/text-field';
import { makeBusiness } from './actions';

type Option = { value: string; label: string; detail?: string };
type NewBusinessFormProps = {
  labels: Record<
    | 'name'
    | 'region'
    | 'regionHint'
    | 'industry'
    | 'industryHint'
    | 'branch'
    | 'branchHint'
    | 'branchDefault'
    | 'make',
    string
  >;
  regions: Option[];
  industries: Option[];
};

export function NewBusinessForm({ labels, regions, industries }: NewBusinessFormProps) {
  return (
    <Form action={makeBusiness}>
      <TextField name="name" label={labels.name} autoComplete="organization" required />
      <SelectField
        name="industry"
        label={labels.industry}
        placeholder={labels.industryHint}
        options={industries}
        required
      />
      <RadioGroup
        name="region"
        label={labels.region}
        hint={labels.regionHint}
        options={regions}
        required
      />
      <TextField
        name="branch"
        label={labels.branch}
        hint={labels.branchHint}
        defaultValue={labels.branchDefault}
        autoComplete="off"
        required
      />
      <div>
        <SubmitButton>{labels.make}</SubmitButton>
      </div>
    </Form>
  );
}
