'use client';

import { useState, type ReactElement, type ReactNode } from 'react';
import { withLists } from '@/app/app/staff/place-fields';
import { Form, SubmitButton, type FormResult } from '@/components/ui/form';
import { Dialog } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/toast';

type WorkProps = {
  submit: string;
  isDanger?: boolean;
  /** Shown when it worked. */
  done: string;
  action: (data: FormData) => Promise<FormResult>;
  /** Names of fields with several boxes. */
  lists?: readonly string[];
  children?: ReactNode;
};

export type WorkDialogProps = WorkProps & {
  trigger: ReactElement;
  title: string;
  /** What will happen. */
  text?: string;
};

/** Asks for what a work needs, says what will happen, and does it. */
export function WorkDialog({ trigger, title, text, ...work }: WorkDialogProps) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog trigger={trigger} title={title} description={text} open={open} onOpenChange={setOpen}>
      <WorkForm {...work} onDone={() => setOpen(false)} />
    </Dialog>
  );
}

/** The same in the page. After it is saved, the fields stay as they are. */
export function WorkForm(props: WorkProps & { onDone?: () => void }) {
  const { submit, isDanger, done, action, lists = [], children, onDone } = props;
  const toast = useToast();
  return (
    <Form
      action={(data) => action(withLists(data, ...lists))}
      onDone={() => {
        onDone?.();
        toast({ text: done });
      }}
    >
      {children}
      <div>
        <SubmitButton variant={isDanger ? 'danger' : 'primary'}>{submit}</SubmitButton>
      </div>
    </Form>
  );
}
