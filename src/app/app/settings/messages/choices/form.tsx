'use client';

import type { ReactNode } from 'react';
import { Form, SubmitButton, type FormResult } from '@/components/ui/form';
import { useToast } from '@/components/ui/toast';

type ChoicesFormProps = {
  action: (data: FormData) => Promise<FormResult>;
  submit: string;
  done: string;
  children: ReactNode;
};
export function ChoicesForm({ action, submit, done, children }: ChoicesFormProps) {
  const toast = useToast();
  return (
    <Form action={action} onDone={() => toast({ text: done })}>
      {children}
      <div>
        <SubmitButton>{submit}</SubmitButton>
      </div>
    </Form>
  );
}
