'use client';

import { useState, type ReactNode } from 'react';
import { Form, SubmitButton, type FormResult } from '@/components/ui/form';

/**
 * Sends the search. A phone number must not get into an address, where logs keep it, so for a number
 * the answer comes here: the server leads to the business, or gives a short list.
 */
export function SearchForm(props: {
  action: (data: FormData) => Promise<FormResult & { found?: ReactNode }>;
  submit: string;
  children: ReactNode;
}) {
  const [found, setFound] = useState<ReactNode>(null);
  return (
    <div className="grid gap-4" role="search">
      <Form
        action={async (data) => {
          const { found: list, ...answer } = await props.action(data);
          setFound(list ?? null);
          return answer;
        }}
        className="gap-4 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto] lg:items-end"
      >
        {props.children}
        <div>
          <SubmitButton variant="secondary">{props.submit}</SubmitButton>
        </div>
      </Form>
      {found}
    </div>
  );
}
