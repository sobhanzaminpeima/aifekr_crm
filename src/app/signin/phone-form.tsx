'use client';

import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { askForCode } from './actions';

type PhoneFormProps = { next: string; label: string; send: string };

export function PhoneForm({ next, label, send }: PhoneFormProps) {
  return (
    <Form action={askForCode.bind(null, next)}>
      <TextField kind="phone" name="phone" label={label} required />
      <SubmitButton>{send}</SubmitButton>
    </Form>
  );
}
