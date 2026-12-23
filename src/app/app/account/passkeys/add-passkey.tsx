'use client';

import { browserSupportsWebAuthn, startRegistration, WebAuthnError } from '@simplewebauthn/browser';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Form, SubmitButton, type FormResult } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import { ShownCodes, type CodeTexts } from '../parts/shown-codes';
import { addPasskey, askNewPasskey } from './actions';

type AddPasskeyProps = {
  texts: Record<
    'add' | 'addText' | 'name' | 'make' | 'added' | 'exists' | 'cancelled' | 'unsupported',
    string
  > & { nameProblem: string };
  codeTexts: CodeTexts;
};

export function AddPasskey({ texts, codeTexts }: AddPasskeyProps) {
  const router = useRouter();
  const toast = useToast();
  const [codes, setCodes] = useState<string[]>([]);
  const [round, setRound] = useState(0);

  async function add(data: FormData): Promise<FormResult> {
    if (!browserSupportsWebAuthn()) return { message: texts.unsupported };
    const name = String(data.get('name') ?? '').trim();
    // Before the device asks, or a passkey would stay in it that we do not know.
    if (!name || name.length > 60) return { errors: { name: texts.nameProblem } };
    const { options, ...problem } = await askNewPasskey();
    if (!options) return problem;
    let answer;
    try {
      answer = await startRegistration({ optionsJSON: options });
    } catch (error) {
      if (
        error instanceof WebAuthnError &&
        error.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED'
      ) {
        return { message: texts.exists };
      }
      if (error instanceof WebAuthnError || error instanceof DOMException) {
        return { message: texts.cancelled };
      }
      throw error;
    }
    const { codes: made = [], ...result } = await addPasskey(name, answer);
    if (result.message || result.errors) return result;
    toast({ text: texts.added });
    setRound((now) => now + 1);
    setCodes(made);
    if (made.length === 0) router.refresh();
    return {};
  }

  if (codes.length > 0) {
    return <ShownCodes codes={codes} texts={codeTexts} onKept={() => setCodes([])} />;
  }
  return (
    <Card className="grid gap-4">
      <div className="grid gap-1">
        <h2 className="text-lg">{texts.add}</h2>
        <p className="text-sm text-secondary">{texts.addText}</p>
      </div>
      <Form key={round} action={add}>
        <TextField name="name" label={texts.name} autoComplete="off" required />
        <div>
          <SubmitButton>{texts.make}</SubmitButton>
        </div>
      </Form>
    </Card>
  );
}
