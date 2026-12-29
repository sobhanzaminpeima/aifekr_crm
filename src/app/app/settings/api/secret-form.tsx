'use client';

import { useState, type ReactNode } from 'react';
import { ShownCodes, type CodeTexts } from '@/app/app/account/parts/shown-codes';
import { Form } from '@/components/ui/form';
import type { SecretResult } from './actions';

/** A form whose answer is a secret that is shown once, in place of the form. */
export function SecretForm({
  action,
  texts,
  children,
}: {
  action: (data: FormData) => Promise<SecretResult>;
  texts: CodeTexts;
  children: ReactNode;
}) {
  const [secret, setSecret] = useState<string>();
  if (secret)
    return <ShownCodes codes={[secret]} texts={texts} onKept={() => setSecret(undefined)} />;
  return (
    <Form
      action={async (data) => {
        const { secret: made, ...rest } = await action(data);
        if (made) setSecret(made);
        return rest;
      }}
    >
      {children}
    </Form>
  );
}
