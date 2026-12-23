'use client';

import { useRef, useState, type ReactElement } from 'react';
import { Form, SubmitButton, type FormResult } from '@/components/ui/form';
import { Dialog } from '@/components/ui/overlay';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';

type BranchFormProps = {
  trigger: ReactElement;
  title: string;
  label: string;
  submit: string;
  done: string;
  name?: string;
  action: (data: FormData) => Promise<FormResult>;
};

/** The name of a new or an existing branch. */
export function BranchForm(props: BranchFormProps) {
  const { trigger, title, label, submit, done, name, action } = props;
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const toast = useToast();
  return (
    <Dialog trigger={trigger} title={title} open={open} onOpenChange={setOpen} initialFocus={field}>
      <Form
        action={action}
        onDone={() => {
          setOpen(false);
          toast({ text: done });
        }}
      >
        <TextField
          ref={field}
          name="name"
          label={label}
          defaultValue={name}
          autoComplete="off"
          required
        />
        <div>
          <SubmitButton>{submit}</SubmitButton>
        </div>
      </Form>
    </Dialog>
  );
}
