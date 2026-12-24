'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { ShownCodes, type CodeTexts } from '../parts/shown-codes';
import { confirmAuthenticator } from './actions';
import type { ReactNode } from 'react';

type ConfirmFormProps = {
  texts: Record<'code' | 'confirm', string>;
  codeTexts: CodeTexts;
  /** The key. It goes away together with the form. */
  children: ReactNode;
  /** The button for another key. While the codes are shown there is nothing to restart. */
  restart: ReactNode;
};

/** The first code of the app; after it the recovery codes, when there were none. */
export function ConfirmForm({ texts, codeTexts, children, restart }: ConfirmFormProps) {
  const router = useRouter();
  const [codes, setCodes] = useState<string[]>([]);
  if (codes.length > 0) {
    return <ShownCodes codes={codes} texts={codeTexts} onKept={() => setCodes([])} />;
  }
  return (
    <>
      {children}
      <Form
        action={async (data) => {
          const { codes: made = [], ...result } = await confirmAuthenticator(data);
          if (result.message || result.errors) return result;
          setCodes(made);
          if (made.length === 0) router.refresh();
        }}
      >
        <TextField
          kind="once"
          name="code"
          label={texts.code}
          required
          className="max-w-48 text-xl tracking-widest"
        />
        <div>
          <SubmitButton>{texts.confirm}</SubmitButton>
        </div>
      </Form>
      {restart}
    </>
  );
}
