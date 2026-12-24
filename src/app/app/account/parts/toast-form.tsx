'use client';

import { useState, type ReactNode } from 'react';
import { Form, type FormResult } from '@/components/ui/form';
import { useToast } from '@/components/ui/toast';

type ToastFormProps = {
  action: (data: FormData) => Promise<FormResult>;
  done: string;
  /** For secrets: the fields are empty after they were saved. */
  clear?: boolean;
  children: ReactNode;
};

/** A form that says when it is saved. */
export function ToastForm({ action, done, clear = false, children }: ToastFormProps) {
  const toast = useToast();
  const [round, setRound] = useState(0);
  return (
    <Form
      key={round}
      action={action}
      onDone={() => {
        toast({ text: done });
        if (clear) setRound((now) => now + 1);
      }}
    >
      {children}
    </Form>
  );
}
