'use client';

import { Form, SubmitButton } from '@/components/ui/form';
import { SelectField, TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import { useT } from '@/lib/i18n/client';
import { saveBusiness } from './actions';

type BusinessFormProps = {
  labels: Record<'name' | 'industry' | 'industryHint' | 'saved', string>;
  now: { name: string; industry: string | null };
  industries: { value: string; label: string }[];
};

export function BusinessForm({ labels, now, industries }: BusinessFormProps) {
  const t = useT();
  const toast = useToast();
  return (
    <Form action={saveBusiness} onDone={() => toast({ text: labels.saved })}>
      <TextField
        name="name"
        label={labels.name}
        defaultValue={now.name}
        autoComplete="organization"
        required
      />
      <SelectField
        name="industry"
        label={labels.industry}
        placeholder={now.industry ? undefined : labels.industryHint}
        defaultValue={now.industry ?? ''}
        options={industries}
        required
      />
      <div>
        <SubmitButton>{t('ui.save')}</SubmitButton>
      </div>
    </Form>
  );
}
